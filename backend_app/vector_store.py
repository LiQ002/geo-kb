import hashlib
import json
from typing import Optional
from pathlib import Path

from .config import EMBEDDING_MODEL_NAME, CHROMA_DB_PATH, CHUNK_SIZE, CHUNK_OVERLAP
from .models import Chunk, SearchResult
from .chunk_splitter import ChunkSplitter

class VectorStore:
    def __init__(self):
        self._embedding_model = None
        self._chroma_client = None
        self._collections = {}
        # 内存降级存储: {module: [{"id","text","metadata","embedding"}]}
        self._mem_store: dict[str, list[dict]] = {}

    def _get_embedding_model(self):
        if self._embedding_model is not None:
            return self._embedding_model
        try:
            from sentence_transformers import SentenceTransformer
            model_path = self._resolve_model_path(EMBEDDING_MODEL_NAME)
            self._embedding_model = SentenceTransformer(model_path)
            return self._embedding_model
        except ImportError:
            try:
                from FlagEmbedding import FlagModel
                model_path = self._resolve_model_path(EMBEDDING_MODEL_NAME)
                self._embedding_model = FlagModel(model_path, query_instruction="为这个句子生成表示以用于检索相关文章：")
                return self._embedding_model
            except ImportError:
                return None

    def _resolve_model_path(self, model_name: str) -> str:
        from pathlib import Path
        home = Path.home()
        cache = home / ".cache" / "modelscope"
        candidates = []
        # 1) 新版 modelscope: models/{org}--{model}/snapshots/{branch}/
        if "/" in model_name:
            flat = model_name.replace("/", "--")
            snap_dir = cache / "models" / flat / "snapshots"
            if snap_dir.exists():
                for branch in snap_dir.iterdir():
                    if branch.is_dir() and any(branch.iterdir()):
                        candidates.append(str(branch))
        # 2) hub/models/{org}/{model_with_dots_replaced}
        if "/" in model_name:
            org, mdl = model_name.split("/", 1)
            mdl_dir = mdl.replace(".", "___")
            candidates.append(str(cache / "hub" / "models" / org / mdl_dir))
        # 3) 旧版下划线格式
        candidates.append(str(cache / "hub" / model_name.replace("/", "_")))
        # 4) 直接路径
        p = Path(model_name)
        if p.exists():
            candidates.append(str(p))
        for c in candidates:
            if Path(c).exists():
                return c
        return model_name

    def _get_chroma_client(self):
        if self._chroma_client is not None:
            return self._chroma_client
        try:
            import chromadb
            self._chroma_client = chromadb.PersistentClient(path=CHROMA_DB_PATH)
            return self._chroma_client
        except ImportError:
            return None

    @property
    def mode(self) -> str:
        return "chroma" if self._get_chroma_client() is not None else "memory"

    def _get_or_create_collection(self, module: str):
        client = self._get_chroma_client()
        if client is None:
            return None
        if module not in self._collections:
            self._collections[module] = client.get_or_create_collection(
                name=f"geo_{module}",
                metadata={"hnsw:space": "cosine"}
            )
        return self._collections[module]

    def _embed(self, texts: list[str]) -> list[list[float]]:
        model = self._get_embedding_model()
        if model is not None:
            if hasattr(model, "encode"):
                embeddings = model.encode(texts, normalize_embeddings=True)
                return embeddings.tolist()
            elif hasattr(model, "encode_queries"):
                return model.encode_queries(texts).tolist()
        return self._hash_embedding(texts)

    def _hash_embedding(self, texts: list[str]) -> list[list[float]]:
        import random
        dim = 1024
        results = []
        for text in texts:
            h = hashlib.sha256(text.encode()).digest()
            rng = random.Random(h)
            results.append([rng.gauss(0, 1) for _ in range(dim)])
        return results

    def add_chunks(self, chunks: list[Chunk]) -> int:
        splitter = ChunkSplitter(CHUNK_SIZE, CHUNK_OVERLAP)
        all_sub_chunks = []
        for chunk in chunks:
            all_sub_chunks.extend(splitter.split(chunk))

        if not all_sub_chunks:
            return 0

        module = all_sub_chunks[0].module
        collection = self._get_or_create_collection(module)

        texts = [c.text for c in all_sub_chunks]
        embeddings = self._embed(texts)
        ids = [hashlib.md5(f"{c.doc_id}_{c.chunk_index}_{i}".encode()).hexdigest() for i, c in enumerate(all_sub_chunks)]
        metadatas = [c.to_dict() for c in all_sub_chunks]

        if collection is not None:
            # ChromaDB 模式
            collection.add(
                ids=ids,
                documents=texts,
                embeddings=embeddings,
                metadatas=metadatas,
            )
        else:
            # 内存降级模式
            if module not in self._mem_store:
                self._mem_store[module] = []
            for i, c in enumerate(all_sub_chunks):
                self._mem_store[module].append({
                    "id": ids[i],
                    "text": texts[i],
                    "metadata": metadatas[i],
                    "embedding": embeddings[i],
                })
        return len(all_sub_chunks)

    def search(self, query: str, module: Optional[str] = None, top_k: int = 5) -> list[SearchResult]:
        query_embedding = self._embed([query])[0]

        # ChromaDB 模式
        collection = self._get_or_create_collection(module or "default") if module else None
        if collection is not None:
            where = {"module": module} if module else None
            results = collection.query(
                query_embeddings=[query_embedding],
                n_results=top_k,
                where=where,
            )
            search_results = []
            if results and results.get("documents"):
                for i, doc in enumerate(results["documents"][0]):
                    meta = results["metadatas"][0][i] if results.get("metadatas") else {}
                    dist = results["distances"][0][i] if results.get("distances") else 0
                    score = 1 - dist
                    chunk = Chunk(
                        text=doc,
                        module=meta.get("module", module or ""),
                        source_file=meta.get("source_file", ""),
                        source_location=meta.get("source_location", ""),
                        chunk_index=meta.get("chunk_index", 0),
                        page=meta.get("page"),
                        sheet=meta.get("sheet"),
                        doc_id=meta.get("doc_id", ""),
                        extra=meta.get("extra", {}),
                    )
                    search_results.append(SearchResult(chunk=chunk, score=score))
            return search_results

        # 内存降级模式 - 余弦相似度检索
        search_results = []
        candidates = []
        for m, items in self._mem_store.items():
            if module and m != module:
                continue
            for item in items:
                emb = item["embedding"]
                score = self._cosine_sim(query_embedding, emb)
                candidates.append((item, score))
        candidates.sort(key=lambda x: x[1], reverse=True)
        for item, score in candidates[:top_k]:
            meta = item["metadata"]
            chunk = Chunk(
                text=item["text"],
                module=meta.get("module", module or ""),
                source_file=meta.get("source_file", ""),
                source_location=meta.get("source_location", ""),
                chunk_index=meta.get("chunk_index", 0),
                page=meta.get("page"),
                sheet=meta.get("sheet"),
                doc_id=meta.get("doc_id", ""),
                extra=meta.get("extra", {}),
            )
            search_results.append(SearchResult(chunk=chunk, score=score))
        return search_results

    @staticmethod
    def _cosine_sim(a: list[float], b: list[float]) -> float:
        import math
        dot = sum(x * y for x, y in zip(a, b))
        na = math.sqrt(sum(x * x for x in a))
        nb = math.sqrt(sum(x * x for x in b))
        return dot / (na * nb + 1e-8) if na and nb else 0

    def delete_by_doc_id(self, module: str, doc_id: str) -> int:
        collection = self._get_or_create_collection(module)
        if collection is not None:
            try:
                existing = collection.get(where={"doc_id": doc_id})
                if existing and existing.get("ids"):
                    collection.delete(ids=existing["ids"])
                    return len(existing["ids"])
            except Exception:
                pass
            return 0
        # 内存模式
        if module not in self._mem_store:
            return 0
        before = len(self._mem_store[module])
        self._mem_store[module] = [x for x in self._mem_store[module] if x["metadata"].get("doc_id") != doc_id]
        return before - len(self._mem_store[module])

    def get_collection_stats(self, module: str) -> dict:
        collection = self._get_or_create_collection(module)
        if collection is not None:
            try:
                count = collection.count()
                return {"count": count, "module": module}
            except Exception:
                return {"count": 0, "module": module}
        return {"count": len(self._mem_store.get(module, [])), "module": module}

    def list_collections(self) -> list[str]:
        client = self._get_chroma_client()
        if client is not None:
            try:
                return [c.name for c in client.list_collections()]
            except Exception:
                pass
        return list(self._mem_store.keys())

    def is_ready(self) -> bool:
        return True  # 内存模式也可用

    def preload_embedding(self):
        """启动时预加载 embedding 模型（异步调用，不阻塞主线程）"""
        if self._embedding_model is not None:
            return
        try:
            self._get_embedding_model()
        except Exception:
            pass  # 加载失败也不影响启动，首次检索时会重试

    def get_status(self) -> dict:
        # 触发一次懒加载检测（不阻塞），报告真实状态
        model_loaded = self._embedding_model is not None
        chroma_ok = self._get_chroma_client() is not None
        return {
            "mode": "chroma" if chroma_ok else ("memory" if self._mem_store else "not-initialized"),
            "chroma_ready": chroma_ok,
            "embedding_model": EMBEDDING_MODEL_NAME,
            "embedding_loaded": model_loaded,
            "model_type": "sentence-transformers" if model_loaded else "not-loaded",
            "db_path": CHROMA_DB_PATH,
            "mem_collections": list(self._mem_store.keys()),
        }

vector_store = VectorStore()
