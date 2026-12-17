"""Uzun süren embedding işini bellek tükenmesine karşı koruyan yardımcılar.

Neden var?
    Embedding modeli tek bir metni işlerken kısa süreliğine yaklaşık 2 GB ek
    bellek ister. O anda başka programlar belleği doldurmuşsa ONNX Runtime
    "bad allocation" hatası verir. Bu dosya iki soruyu yanıtlar:
    "Şu an yeterli bellek var mı?" ve "Bu hata bellek yüzünden mi çıktı?"
"""

from __future__ import annotations

import ctypes
import os
import threading
import time

# ONNX Runtime belleğe özel bir hata sınıfı vermiyor; nedeni yalnızca mesajdan
# anlayabiliyoruz. Buradaki ifadeler sync_errors tablosundaki gerçek hatalardan.
_MEMORY_ERROR_MARKERS = (
    "bad allocation",
    "bad_alloc",
    "could not allocate",
    "failed to allocate",
    "out of memory",
    "not enough memory",
)


class MemoryPressureError(RuntimeError):
    """Bellek tüm denemelere rağmen açılmadı; suç belgede değil, bilgisayarda."""


class _MemoryStatus(ctypes.Structure):
    """Windows'un GlobalMemoryStatusEx işlevinin doldurduğu tablo."""

    _fields_ = [
        ("dwLength", ctypes.c_ulong),
        ("dwMemoryLoad", ctypes.c_ulong),
        ("ullTotalPhys", ctypes.c_ulonglong),
        ("ullAvailPhys", ctypes.c_ulonglong),
        ("ullTotalPageFile", ctypes.c_ulonglong),
        ("ullAvailPageFile", ctypes.c_ulonglong),
        ("ullTotalVirtual", ctypes.c_ulonglong),
        ("ullAvailVirtual", ctypes.c_ulonglong),
        ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
    ]


def available_memory_gb() -> float | None:
    """Ayrılabilecek belleği GB olarak döndürür; ölçülemiyorsa ``None``.

    Boş RAM'e değil "RAM + disk belleği dosyası" toplamına bakıyoruz, çünkü
    "bad allocation" hatası Windows'ta bu toplam dolunca oluşur.
    """

    if os.name != "nt":
        return None
    status = _MemoryStatus()
    status.dwLength = ctypes.sizeof(status)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
        return None
    return status.ullAvailPageFile / 1024**3


def is_memory_error(error: BaseException) -> bool:
    """Hatanın (veya onu doğuran hatanın) bellek yetersizliği olup olmadığı."""

    current: BaseException | None = error
    while current is not None:
        if isinstance(current, (MemoryError, MemoryPressureError)):
            return True
        message = str(current).casefold()
        if any(marker in message for marker in _MEMORY_ERROR_MARKERS):
            return True
        current = current.__cause__
    return False


def wait_for_memory(
    minimum_gb: float,
    *,
    timeout_seconds: float,
    stop_event: threading.Event,
    poll_seconds: float = 5.0,
) -> bool:
    """Yeterli bellek açılana kadar bekler.

    Bellek yeterliyse ``True``; süre dolduysa veya iş durdurulduysa ``False``.
    """

    deadline = time.monotonic() + timeout_seconds
    warned = False
    while True:
        available = available_memory_gb()
        # Ölçüm yapılamayan sistemde işi engellemiyoruz; hata olursa yeniden
        # deneme mekanizması yine devrede.
        if available is None or available >= minimum_gb:
            return True
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return False
        if not warned:
            print(
                f"\nBellek az ({available:.1f} GB); en az {minimum_gb:.1f} GB "
                "açılması bekleniyor. Kullanılmayan programları kapatabilirsiniz.",
                flush=True,
            )
            warned = True
        # sleep yerine wait: durdurma isteği gelirse hemen uyanır.
        if stop_event.wait(min(poll_seconds, remaining)):
            return False
