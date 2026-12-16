"""Embedding sırasında bellek biterse hattın veri kaybetmediğini sınar."""

from __future__ import annotations

import threading

import pytest

import src.titck_pipeline as titck_pipeline
from src import memory_guard
from src.database import (
    apply_pipeline_events,
    create_sync_run,
    get_documents,
    initialize_database,
    insert_medicine,
    iter_pipeline_documents,
    register_document_catalog,
)
from src.embeddings import EmbeddingError

# 10.09.2026'da sync_errors tablosuna yazılan gerçek hatanın kısaltılmışı.
REAL_ERROR = (
    "Embedding grubu üretilemedi: OnnxRuntimeGenAIException: Could not allocate "
    "the key-value cache buffer of shape: [batch_size (1)]"
)


def _vectors(texts):
    return [[1.0, 0.5] for _ in texts]


def _prepare_documents(tmp_path, monkeypatch, count):
    """PDF indirmeden, metni hazır ``count`` belgeyle geçici veritabanı kurar."""

    database_path = tmp_path / "memory.db"
    initialize_database(database_path)
    medicine_ids = []
    for index in range(count):
        medicine_id = insert_medicine(f"TEST {index} MG", database_path=database_path)
        medicine_ids.append(medicine_id)
        register_document_catalog(
            [
                {
                    "medicine_id": medicine_id,
                    "document_type": "KT",
                    "document_url": f"https://www.titck.gov.tr/{index}.pdf",
                }
            ],
            database_path=database_path,
        )
        # Gerçek akıştaki gibi: belge önceden indirilmiş olarak kayıtlı.
        document = get_documents(medicine_id, database_path=database_path)[0]
        apply_pipeline_events(
            [
                {
                    "kind": "download_done",
                    "document_id": int(document["document_id"]),
                    "local_path": str(tmp_path / f"{index}.pdf"),
                    "content_hash": f"hash-{index}",
                    "downloaded_at": "2026-12-16T00:00:00+00:00",
                    "retry_count": 0,
                }
            ],
            sync_run_id=create_sync_run("hazirlik", database_path=database_path),
            database_path=database_path,
        )
    text = "1. TEST nedir ve ne için kullanılır?\nKayıtlı endikasyon bilgisi.\n"
    monkeypatch.setattr(titck_pipeline, "_cached_download_is_valid", lambda task: True)
    monkeypatch.setattr(titck_pipeline, "_extract_pdf_text", lambda path: text)
    return database_path, medicine_ids


def _run(database_path, embedding_function):
    return titck_pipeline.run_document_pipeline(
        sync_run_id=create_sync_run("test", database_path=database_path),
        min_free_gb=0.0,
        database_path=database_path,
        embedding_function=embedding_function,
        show_progress=False,
    )


def test_memory_error_is_recognized_through_cause_chain():
    wrapped = EmbeddingError("Embedding üretilemedi")
    wrapped.__cause__ = RuntimeError("bad allocation")

    assert memory_guard.is_memory_error(EmbeddingError(REAL_ERROR))
    assert memory_guard.is_memory_error(wrapped)
    assert not memory_guard.is_memory_error(EmbeddingError("boyut uyuşmuyor"))


def test_wait_for_memory_waits_until_memory_is_free(monkeypatch):
    readings = iter([0.5, 1.0, 4.0])
    monkeypatch.setattr(memory_guard, "available_memory_gb", lambda: next(readings))

    assert memory_guard.wait_for_memory(
        2.5, timeout_seconds=5, stop_event=threading.Event(), poll_seconds=0.001
    )


def test_wait_for_memory_gives_up_after_timeout(monkeypatch):
    monkeypatch.setattr(memory_guard, "available_memory_gb", lambda: 0.5)

    assert not memory_guard.wait_for_memory(
        2.5, timeout_seconds=0.01, stop_event=threading.Event(), poll_seconds=0.001
    )


def test_temporary_memory_error_is_retried_with_fresh_model(monkeypatch):
    calls, reloads = [], []

    def embed(texts):
        calls.append(len(texts))
        if len(calls) == 1:
            raise EmbeddingError(REAL_ERROR)
        return _vectors(texts)

    monkeypatch.setattr(titck_pipeline, "wait_for_memory", lambda *a, **k: True)
    monkeypatch.setattr(
        titck_pipeline, "close_embedding_model", lambda: reloads.append(True)
    )

    result = titck_pipeline._embed_with_memory_recovery(
        ["bir", "iki"], embed, threading.Event(), True
    )

    assert len(result) == 2
    assert calls == [2, 2]  # grup bölünmedi, aynı grup yeniden denendi
    assert reloads == [True]


def test_persistent_memory_error_pauses_and_resume_completes(tmp_path, monkeypatch):
    database_path, medicine_ids = _prepare_documents(tmp_path, monkeypatch, 3)
    finished_first = threading.Event()

    def embed(texts):
        if finished_first.is_set():
            raise EmbeddingError(REAL_ERROR)
        finished_first.set()
        return _vectors(texts)

    paused = _run(database_path, embed)

    assert paused["safely_paused"] is True
    assert paused["embedded_documents"] == 1  # hata öncesindeki belge kayıtlı
    assert paused["failed_retryable"] == paused["failed_permanent"] == 0
    remaining = list(iter_pipeline_documents(resume=False, database_path=database_path))
    assert len(remaining) == 2

    resumed = _run(database_path, _vectors)

    assert resumed["embedded_documents"] == 2
    assert resumed["safely_paused"] is False
    for medicine_id in medicine_ids:
        document = get_documents(medicine_id, database_path=database_path)[0]
        assert document["embedding_status"] == "DONE"


def test_ordinary_error_fails_only_its_own_document(tmp_path, monkeypatch):
    database_path, _ = _prepare_documents(tmp_path, monkeypatch, 3)

    def embed(texts):
        if any("TEST 1 MG" in text for text in texts):
            raise EmbeddingError("geçersiz yanıt")
        return _vectors(texts)

    result = _run(database_path, embed)

    assert result["embedded_documents"] == 2
    assert result["failed_retryable"] == 1
    assert result["safely_paused"] is False


def test_available_memory_is_positive_on_windows():
    value = memory_guard.available_memory_gb()
    if value is None:
        pytest.skip("Bellek ölçümü yalnızca Windows'ta var")
    assert value > 0
