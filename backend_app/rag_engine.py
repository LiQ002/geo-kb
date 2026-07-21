import json
import time
import httpx
from typing import Optional
from .vector_store import vector_store
from .config import TOP_K, load_llm_config, LLM_PROVIDERS
from .models import SearchResult

SYSTEM_PROMPTS = {
    "industry_access": """你是GEO行业准入查询助手。根据检索到的资料，回答用户关于行业准入的问题。
请将结果整理为JSON格式：{"summary":"摘要","items":[{"category":"分类","sub_industry":"子行业","allowed":true/false,"note":"备注"}],"source":"来源文件"}
如果无法确定，请如实说明。""",

    "pricing": """你是GEO产品报价助手。根据检索到的报价资料，回答用户关于产品价格、套餐内容的问题。
请将结果整理为JSON格式：{"summary":"摘要","plans":[{"name":"套餐名","price":"价格","features":["特性1","特性2"],"suitable_for":"适合谁"}],"source":"来源文件"}""",

    "product": """你是GEO产品介绍助手。根据检索到的产品资料，回答用户关于产品功能、特点的问题。
请将结果整理为JSON格式：{"summary":"摘要","features":["特性1","特性2"],"details":"详细说明","source":"来源文件"}""",

    "service": """你是GEO服务流程助手。根据检索到的流程资料，回答用户关于服务流程、SOP的问题。
请将结果整理为JSON格式：{"summary":"摘要","steps":[{"step":1,"title":"步骤名","description":"描述"}],"source":"来源文件"}""",

    "sales": """你是GEO销售话术助手。根据检索到的话术资料，为用户生成合适的销售话术。
请将结果整理为JSON格式：{"scenario":"场景","opener":"开场白","key_points":["要点1","要点2"],"full_script":"完整话术","source":"来源文件"}
如果用户要求改写或调整语气，请基于上下文重新生成。""",

    "cases": """你是GEO成功案例助手。根据检索到的案例资料，回答用户关于客户案例的问题。
请将结果整理为JSON格式：{"summary":"摘要","cases":[{"client":"客户","industry":"行业","solution":"方案","result":"效果"}],"source":"来源文件"}""",

    "marketing": """你是GEO外宣素材助手。根据检索到的素材资料，回答用户关于外宣素材的问题。
请将结果整理为JSON格式：{"summary":"摘要","materials":[{"type":"类型","title":"标题","content":"内容","source":"来源"}],"source":"来源文件"}""",
}


class RAGEngine:
    def __init__(self):
        self._config_cache = None
        # #7 降级保障：连续失败计数 + 冷却窗口
        self._consecutive_failures = 0
        self._failure_cooldown_until = 0.0  # unix 时间戳，在此之前直接走降级
        self._FAILURE_THRESHOLD = 3        # 连续失败 3 次后进入冷却
        self._COOLDOWN_SECONDS = 300       # 冷却 5 分钟

    def _get_config(self) -> dict:
        """获取 LLM 配置（带缓存）"""
        if self._config_cache is not None:
            return self._config_cache
        self._config_cache = load_llm_config()
        return self._config_cache

    def reload_config(self):
        """重新加载配置（配置更新后调用）"""
        self._config_cache = None
        # 配置更新后重置失败状态
        self._consecutive_failures = 0
        self._failure_cooldown_until = 0.0

    def _is_configured(self) -> bool:
        """检查 LLM 是否已配置 API Key"""
        cfg = self._get_config()
        return bool(cfg.get("api_key"))

    def _is_in_cooldown(self) -> bool:
        """是否处于失败冷却期（配额耗尽 / API 不可达时自动启用）"""
        return time.time() < self._failure_cooldown_until

    def _record_success(self):
        self._consecutive_failures = 0
        self._failure_cooldown_until = 0.0

    def _record_failure(self, error_msg: str = ""):
        """记录一次失败，达到阈值后进入冷却"""
        self._consecutive_failures += 1
        # 关键词触发立即冷却（无需等阈值）
        kw_immediate = ["429", "rate_limit", "quota", "insufficient", "余额", "配额", "额度"]
        if any(k.lower() in error_msg.lower() for k in kw_immediate):
            self._failure_cooldown_until = time.time() + self._COOLDOWN_SECONDS
            return
        if self._consecutive_failures >= self._FAILURE_THRESHOLD:
            self._failure_cooldown_until = time.time() + self._COOLDOWN_SECONDS

    def _call_api(self, messages: list, max_tokens: int = 2048) -> str:
        """调用 OpenAI 兼容 API"""
        cfg = self._get_config()
        base_url = cfg.get("base_url", "").rstrip("/")
        api_key = cfg.get("api_key", "")
        model = cfg.get("model", "qwen-plus")

        if not api_key:
            return ""

        url = f"{base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": model,
            "messages": messages,
            "max_tokens": max_tokens,
            "temperature": 0.7,
            "top_p": 0.9,
        }

        try:
            with httpx.Client(timeout=60.0) as client:
                resp = client.post(url, json=payload, headers=headers)
                resp.raise_for_status()
                data = resp.json()
                self._record_success()
                return data["choices"][0]["message"]["content"]
        except httpx.HTTPStatusError as e:
            self._record_failure(str(e))
            return json.dumps({"error": f"API调用失败({e.response.status_code}): {str(e)}"}, ensure_ascii=False)
        except Exception as e:
            self._record_failure(str(e))
            return json.dumps({"error": f"API调用失败: {str(e)}"}, ensure_ascii=False)

    def _generate(self, prompt: str, system: str, max_tokens: int = 2048) -> str:
        """生成回答：有 API Key 且未冷却 → 走 API；否则走降级模式（规则引擎）"""
        # 未配置 → 直接降级
        if not self._is_configured():
            return self._format_fallback_response(prompt, system)

        # 冷却期 → 走规则引擎，并在响应中标注降级原因
        if self._is_in_cooldown():
            resp = self._format_fallback_response(prompt, system)
            try:
                parsed = json.loads(resp)
                parsed["fallback"] = True
                parsed["fallback_reason"] = "LLM连续失败/配额耗尽，自动切纯代码规则引擎（5分钟后重试）"
                return json.dumps(parsed, ensure_ascii=False)
            except Exception:
                return resp

        messages = [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ]
        return self._call_api(messages, max_tokens)

    def _format_fallback_response(self, query: str, system: str) -> str:
        """降级模式：未配置 API Key 时返回原始检索结果"""
        results = vector_store.search(query, module=None, top_k=TOP_K)
        if not results:
            return json.dumps({"error": "未找到相关资料", "query": query}, ensure_ascii=False)

        context = "\n---\n".join([f"[来源: {r.chunk.source_file} {r.chunk.source_location}]\n{r.chunk.text}" for r in results])
        items = [
            {
                "source_file": r.chunk.source_file,
                "source_location": r.chunk.source_location,
                "text": r.chunk.text[:500],
                "score": round(r.score, 4),
            }
            for r in results
        ]
        return json.dumps({
            "summary": f"找到 {len(results)} 条相关资料（未配置LLM API，返回原始检索结果）",
            "items": items,
            "context": context,
            "fallback": True,
        }, ensure_ascii=False)

    def query(self, user_query: str, module: Optional[str] = None, history: list = None, top_k: int = TOP_K) -> dict:
        results = vector_store.search(user_query, module=module, top_k=top_k)
        if not results:
            return {"answer": "未找到相关资料", "sources": [], "module": module}

        context = "\n\n".join([
            f"[来源: {r.chunk.source_file} {r.chunk.source_location}]\n{r.chunk.text}"
            for r in results
        ])

        system_prompt = SYSTEM_PROMPTS.get(module, SYSTEM_PROMPTS["sales"])
        history_text = ""
        if history:
            history_text = "\n\n之前的对话：\n" + "\n".join([f"用户：{h.get('user','')}\n助手：{h.get('assistant','')}" for h in history[-3:]])

        prompt = f"""检索到的相关资料：
{context}

用户问题：{user_query}{history_text}

请根据资料回答用户问题，并整理为JSON格式。

重要规则（元标记保留）：
1. 资料中可能包含 [URL:地址] 和 [IMAGE:路径] 标记，这些代表原文中的超链接和图片
2. 在你的回答中，如果引用了包含标记的原文内容，请保留 [URL:地址] 和 [IMAGE:路径] 标记原样输出，不要删除
3. 如果回答中不需要引用带标记的内容，可以不加标记
4. 前端会自动把 [URL:地址] 转为可点击链接，[IMAGE:路径] 转为图片展示"""

        raw_response = self._generate(prompt, system_prompt)

        try:
            parsed = json.loads(raw_response)
        except json.JSONDecodeError:
            for start, end in [("```json", "```"), ("```", "```"), ("{", "}")]:
                if start in raw_response:
                    s = raw_response.find(start) + len(start)
                    e = raw_response.find(end, s) if end != start else raw_response.rfind(end)
                    if e > s:
                        try:
                            parsed = json.loads(raw_response[s:e].strip())
                            break
                        except json.JSONDecodeError:
                            continue
            else:
                parsed = {"answer": raw_response, "sources": [], "raw": True}

        sources = [
            {
                "file": r.chunk.source_file,
                "location": r.chunk.source_location,
                "page": r.chunk.page,
                "sheet": r.chunk.sheet,
                "score": round(r.score, 4),
                "preview": r.chunk.text[:200],
            }
            for r in results
        ]

        if isinstance(parsed, dict):
            parsed["sources"] = sources
            parsed["module"] = module
            return parsed
        return {"answer": raw_response, "sources": sources, "module": module}

    def get_status(self) -> dict:
        cfg = self._get_config()
        provider = cfg.get("provider", "custom")
        provider_info = LLM_PROVIDERS.get(provider, {})
        in_cooldown = self._is_in_cooldown()
        return {
            "llm_mode": "api",
            "provider": provider,
            "provider_label": provider_info.get("label", "自定义"),
            "model": cfg.get("model", ""),
            "base_url": cfg.get("base_url", ""),
            "configured": bool(cfg.get("api_key")),
            "top_k": TOP_K,
            "in_cooldown": in_cooldown,
            "consecutive_failures": self._consecutive_failures,
            "cooldown_remaining": max(0, int(self._failure_cooldown_until - time.time())) if in_cooldown else 0,
            "degraded": in_cooldown,  # 是否处于降级模式
        }

    def test_connection(self) -> dict:
        """测试 LLM API 连接是否正常"""
        if not self._is_configured():
            return {"success": False, "error": "未配置 API Key"}
        try:
            resp = self._call_api([{"role": "user", "content": "你好"}], max_tokens=50)
            if resp and "error" not in resp:
                return {"success": True, "response": resp[:100]}
            return {"success": False, "error": resp[:200] if resp else "无响应"}
        except Exception as e:
            return {"success": False, "error": str(e)}


rag_engine = RAGEngine()
