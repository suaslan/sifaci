"""Tüm testler için ortak hazırlık: gerçek veriden yalıtım.

Bu dosya ne işe yarar?
    pytest, test dosyalarını yüklemeden ÖNCE bu dosyayı otomatik çalıştırır.
    Tek görevi, config.py içe aktarılmadan önce veri klasörünü
    (SIFACI_STORAGE_ROOT) boş, geçici bir klasöre yönlendirmektir.

Neden gerekli?
    config.py veritabanı yolunu içe aktarıldığı anda bir kez hesaplar. Testler
    gerçek klasörü görürse D:\\SifaciAI\\data\\medicines.db dosyasına (37.824
    ilaç, saatlerce süren TİTCK aktarımı) yazabilir. Bu dosya bunu imkânsız kılar.

Neden değişkeni HER ZAMAN eziyoruz (setdefault değil)?
    scripts/storage.ps1 terminalde SIFACI_STORAGE_ROOT=D:\\SifaciAI ayarlar.
    Testler o terminalden çalıştırılırsa "varsa dokunma" mantığı gerçek klasörü
    kullanırdı. Bilerek farklı bir test klasörü istenirse
    SIFACI_TEST_STORAGE_ROOT verilir (GitHub Actions böyle yapar).
"""

from __future__ import annotations

import atexit
import os
import shutil
import tempfile
from pathlib import Path

_explicit_test_root = os.getenv("SIFACI_TEST_STORAGE_ROOT")
if _explicit_test_root:
    TEST_STORAGE_ROOT = Path(_explicit_test_root).expanduser().resolve()
    TEST_STORAGE_ROOT.mkdir(parents=True, exist_ok=True)
else:
    TEST_STORAGE_ROOT = Path(tempfile.mkdtemp(prefix="sifaci-test-")).resolve()
    # Kendi oluşturduğumuz geçici klasörü test oturumu bitince siliyoruz.
    atexit.register(shutil.rmtree, TEST_STORAGE_ROOT, ignore_errors=True)

os.environ["SIFACI_STORAGE_ROOT"] = str(TEST_STORAGE_ROOT)
# Yalıtım testinin (test_storage_isolation.py) karşılaştırma yapabilmesi için
# hazırlanan klasörü ayrı bir değişkende de bırakıyoruz. Bu dosyayı oradan
# içe aktarmak, dosyanın ikinci kez çalışıp yeni bir klasör üretmesine yol açardı.
os.environ["SIFACI_ISOLATED_TEST_ROOT"] = str(TEST_STORAGE_ROOT)
