"""Güvenlik testi: testler gerçek veri klasörünü asla kullanmamalı.

Bu dosya ne işe yarar?
    conftest.py'deki yalıtımın gerçekten çalıştığını kanıtlar. Biri ileride
    conftest.py'yi bozar ya da config.py'deki yol mantığını değiştirirse bu
    test kırmızıya döner ve PR birleştirilemez.
"""

from __future__ import annotations

import os
from pathlib import Path

import config

REAL_WINDOWS_ROOT = Path("D:/SifaciAI").resolve()


def _isolated_root() -> Path:
    """conftest.py'nin hazırladığı test klasörünü döndürür."""

    value = os.environ.get("SIFACI_ISOLATED_TEST_ROOT")
    assert value, "conftest.py yüklenmemiş: testler yalıtılmamış olabilir!"
    return Path(value).resolve()


def test_storage_root_points_to_test_folder() -> None:
    """config.STORAGE_ROOT, conftest'in hazırladığı test klasörü olmalı."""

    assert config.STORAGE_ROOT == _isolated_root()


def test_database_is_not_the_real_one() -> None:
    """Veritabanı yolu test klasörünün içinde olmalı, gerçek klasörde değil."""

    assert config.DATABASE_PATH.is_relative_to(_isolated_root())
    assert not config.DATABASE_PATH.is_relative_to(REAL_WINDOWS_ROOT)
