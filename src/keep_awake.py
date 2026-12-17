"""Uzun süren aktarım sırasında Windows'un uykuya geçmesini engeller.

Neden var? Aktarım günlerce sürer. 16.12.2026 gecesi bilgisayar 35 dakika sonra
uykuya geçti, işlem sabaha kadar durdu. Bu dosya güç ayarlarını DEĞİŞTİRMEZ:
yalnızca program çalışırken Windows'a "meşgulüm" der. Program bitince veya
kapanınca engel kendiliğinden kalkar. Ekranın kapanmasına izin verilir.
"""

from __future__ import annotations

import ctypes
import os
from collections.abc import Iterator
from contextlib import contextmanager

# Windows SetThreadExecutionState bayrakları.
_ES_CONTINUOUS = 0x80000000
_ES_SYSTEM_REQUIRED = 0x00000001


@contextmanager
def keep_system_awake() -> Iterator[None]:
    """``with`` bloğu sürdükçe bilgisayarı uyanık tutar; Windows dışında etkisizdir."""

    if os.name != "nt":
        yield
        return
    kernel32 = ctypes.windll.kernel32
    kernel32.SetThreadExecutionState(_ES_CONTINUOUS | _ES_SYSTEM_REQUIRED)
    try:
        yield
    finally:
        kernel32.SetThreadExecutionState(_ES_CONTINUOUS)
