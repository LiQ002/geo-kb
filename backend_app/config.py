import os
import json
from pathlib import Path
from enum import Enum

class Module(str, Enum):
    # 国内GEO
    INDUSTRY = "industry_access"
    PRICING = "pricing"
    PRODUCT = "product"
    SERVICE = "service"
    SALES = "sales"
    CASES = "cases"
    MARKETING = "marketing"
    # 出海GEO（前缀 overseas_）
    OVERSEAS_INDUSTRY = "overseas_industry_access"
    OVERSEAS_PRICING = "overseas_pricing"
    OVERSEAS_PRODUCT = "overseas_product"
    OVERSEAS_SERVICE = "overseas_service"
    OVERSEAS_DIAGNOSIS = "overseas_diagnosis"
    OVERSEAS_CASES = "overseas_cases"
    OVERSEAS_MARKETING = "overseas_marketing"

BASE_DIR = Path(__file__).parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
DATA_DIR = BASE_DIR / "data"
IMAGES_DIR = DATA_DIR / "images"   # #6 内嵌图片提取存储目录
DIST_DIR = BASE_DIR / "dist"
LLM_CONFIG_FILE = BASE_DIR / "llm_config.json"

UPLOAD_DIR.mkdir(exist_ok=True)
DATA_DIR.mkdir(exist_ok=True)
IMAGES_DIR.mkdir(parents=True, exist_ok=True)

# Embedding 仍然用本地 bge 模型
EMBEDDING_MODEL_NAME = os.getenv(
    "GEO_EMBEDDING_MODEL",
    str(Path.home() / ".cache/modelscope/hub/models/BAAI/bge-large-zh-v1___5"),
)
CHROMA_DB_PATH = str(DATA_DIR / "chromadb")
CHUNK_SIZE = int(os.getenv("GEO_CHUNK_SIZE", "512"))
CHUNK_OVERLAP = int(os.getenv("GEO_CHUNK_OVERLAP", "50"))
TOP_K = int(os.getenv("GEO_TOP_K", "5"))
MAX_FILE_SIZE_MB = 50

# ---- LLM API 配置 ----
# 支持的服务商预设
LLM_PROVIDERS = {
    "qwen": {
        "label": "通义千问",
        "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1",
        "models": ["qwen-plus", "qwen-turbo", "qwen-max", "qwen-long"],
    },
    "doubao": {
        "label": "豆包",
        "base_url": "https://ark.cn-beijing.volces.com/api/v3",
        "models": ["doubao-pro-4k", "doubao-pro-32k", "doubao-lite-4k"],
    },
    "deepseek": {
        "label": "DeepSeek",
        "base_url": "https://api.deepseek.com/v1",
        "models": ["deepseek-chat", "deepseek-coder"],
    },
    "kimi": {
        "label": "KIMI",
        "base_url": "https://api.moonshot.cn/v1",
        "models": ["moonshot-v1-8k", "moonshot-v1-32k", "moonshot-v1-128k"],
    },
    "yuanbao": {
        "label": "元宝",
        "base_url": "https://api.hunyuan.cloud.tencent.com/v1",
        "models": ["hunyuan-pro", "hunyuan-standard", "hunyuan-lite"],
    },
    "wenxin": {
        "label": "文心一言",
        "base_url": "https://qianfan.baidubce.com/v2",
        "models": ["ernie-4.0-8k", "ernie-3.5-8k", "ernie-speed-128k"],
    },
    "qingyan": {
        "label": "智谱清言",
        "base_url": "https://open.bigmodel.cn/api/paas/v4",
        "models": ["glm-4", "glm-4-air", "glm-4-flash"],
    },
    "custom": {
        "label": "自定义",
        "base_url": "",
        "models": [],
    },
}


def load_llm_config() -> dict:
    """从本地文件加载 LLM 配置"""
    if LLM_CONFIG_FILE.exists():
        try:
            with open(LLM_CONFIG_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {
        "provider": "qwen",
        "api_key": "",
        "base_url": LLM_PROVIDERS["qwen"]["base_url"],
        "model": "qwen-plus",
    }


def save_llm_config(config: dict) -> dict:
    """保存 LLM 配置到本地文件"""
    with open(LLM_CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(config, f, ensure_ascii=False, indent=2)
    return config


MODULE_LABELS = {
    # 国内GEO
    Module.INDUSTRY: "行业准入",
    Module.PRICING: "产品报价",
    Module.PRODUCT: "产品介绍",
    Module.SERVICE: "服务流程",
    Module.SALES: "销售话术",
    Module.CASES: "成功案例",
    Module.MARKETING: "外宣素材",
    # 出海GEO
    Module.OVERSEAS_INDUSTRY: "行业准入",
    Module.OVERSEAS_PRICING: "产品报价",
    Module.OVERSEAS_PRODUCT: "产品介绍",
    Module.OVERSEAS_SERVICE: "服务流程",
    Module.OVERSEAS_DIAGNOSIS: "售前诊断",
    Module.OVERSEAS_CASES: "成功案例",
    Module.OVERSEAS_MARKETING: "外宣素材",
}

# 模块所属的 geo_scope（domestic / overseas）
MODULE_GEO_SCOPE = {
    Module.INDUSTRY: "domestic",
    Module.PRICING: "domestic",
    Module.PRODUCT: "domestic",
    Module.SERVICE: "domestic",
    Module.SALES: "domestic",
    Module.CASES: "domestic",
    Module.MARKETING: "domestic",
    Module.OVERSEAS_INDUSTRY: "overseas",
    Module.OVERSEAS_PRICING: "overseas",
    Module.OVERSEAS_PRODUCT: "overseas",
    Module.OVERSEAS_SERVICE: "overseas",
    Module.OVERSEAS_DIAGNOSIS: "overseas",
    Module.OVERSEAS_CASES: "overseas",
    Module.OVERSEAS_MARKETING: "overseas",
}
