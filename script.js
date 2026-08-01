// ==========================================================
// AYARLAR
// Bunları CSS'teki :root değişkenleriyle senkron tutmalısın.
// ==========================================================
const KAT_SAYISI = 10;        // Binadaki toplam kat sayısı (0'dan 9'a)
const KAT_YUKSEKLIGI = 110;   // style.css içindeki --kat-yukseklik ile AYNI olmalı
const KABIN_KAPASITESI = 10;  // Her kabin en fazla 10 kişi taşıyabilir
const KAT_BASI_SURE = 1000;   // 1 kat hareket süresi (ms)
const KAPI_BEKLEME_SURESI = 1800; // Kabin durunca kapı açık bekleme süresi (ms)
const YOLCU_ISLEM_SURESI = 700;   // Biniş/iniş sayılarının rahat görülmesi için bekleme
const HEDEF_ATAMA_SURESI = 1000;  // Yolcular bindikten sonra hedeflerin görünür atanma süresi

// Her katta bekleyen yolcu sayısını tutan bir "durum" (state) nesnesi.
// Örnek: { 0: 2, 1: 0, 2: 5, ... }
const bekleyenSayilar = {};
const aktifCagrilar = {};

// Kabinlerin ŞU AN hangi katta olduğunu tutan durum nesnesi.
// Bunu bilmezsek "hangi kabin daha yakın, çağrıya o gitsin" kararını
// veremeyiz. Başlangıç değerleri, kabinlerin ilk konumlarıyla eşleşiyor.
const kabinKatlari = { A: 0, B: 1 };

const kabinler = {
    A: {
        harf: 'A',
        kat: 0,
        kisi: 0,
        kuyruk: [],
        hedefYolcular: {},
        hareketEdiyor: false,
        durum: 'Beklemede'
    },
    B: {
        harf: 'B',
        kat: 1,
        kisi: 0,
        kuyruk: [],
        hedefYolcular: {},
        hareketEdiyor: false,
        durum: 'Beklemede'
    }
};

// Sayfadaki .bina elementini bir kere seçip değişkende saklıyoruz,
// her seferinde yeniden aramak yerine.
const binaElementi = document.getElementById('bina');


// ==========================================================
// 1) KATLARI OLUŞTURMA
// document.write yerine createElement + appendChild kullanıyoruz.
// Fark: document.write, sayfa tamamen yüklendikten sonra çağrılırsa
// TÜM SAYFAYI SİLİP BAŞTAN YAZAR. createElement/appendChild ise
// güvenli şekilde mevcut sayfaya ekleme yapar. Modern JS'te hep bu kullanılır.
// ==========================================================
for (let i = 0; i < KAT_SAYISI; i++) {
    bekleyenSayilar[i] = 0; // başlangıçta her katta 0 kişi bekliyor
    aktifCagrilar[i] = { yukari: null, asagi: null };

    const satir = document.createElement('div');   // boş bir <div> oluştur
    satir.className = 'kat-satiri';                 // CSS sınıfını ver
    satir.id = `kat-${i}`;                           // benzersiz id ver

    // innerHTML ile satırın içini dolduruyoruz.
    // Template literal (backtick) + ${i} ile değişkeni metnin içine gömüyoruz.
    satir.innerHTML = `
        <div class="kat-bilgisi">Kat ${i}</div>

        <div class="sensor-bölümü">
            <button class="spawn-btn" onclick="bekleyenDegistir(${i}, -1)">-</button>
            <span class="bekleyen-sayac" id="bekleyen-${i}">0</span>
            <button class="spawn-btn" onclick="bekleyenDegistir(${i}, 1)">+</button>
        </div>

        <div class="cagri-butonlari">
            <button class="btn-cagri" id="yukari-${i}" onclick="cagriYap(${i}, 'yukari')">▲</button>
            <button class="btn-cagri" id="asagi-${i}" onclick="cagriYap(${i}, 'asagi')">▼</button>
        </div>
    `;

    // Oluşturduğumuz satırı gerçekten sayfaya, .bina'nın içine ekliyoruz.
    // Bu satır olmazsa element hafızada kalır ama ekranda görünmez.
    binaElementi.appendChild(satir);
}


// ==========================================================
// 2) ASANSÖR KUYULARINI OLUŞTURMA
// Artık bunu bir kata "gizlice" eklemiyoruz; .bina'nın doğrudan
// çocuğu yapıyoruz ki CSS'teki position:absolute + height:100%
// gerçekten TÜM binayı kaplasın.
// ==========================================================
const katman = document.createElement('div');
katman.className = 'asansor-katmani';
katman.innerHTML = `
    <div class="asansor-kuyusu">
        <div class="asansor-kabini" id="asansor-A" style="bottom: 0px;">
            <span>A kabini</span>
            <span class="kabin-sensor" id="ic-A">İç: 0/${KABIN_KAPASITESI}</span>
            <span class="kabin-durum" id="durum-A">Beklemede</span>
        </div>
    </div>
    <div class="asansor-kuyusu">
        <div class="asansor-kabini" id="asansor-B" style="bottom: ${1 * KAT_YUKSEKLIGI}px;">
            <span>B kabini</span>
            <span class="kabin-sensor" id="ic-B">İç: 0/${KABIN_KAPASITESI}</span>
            <span class="kabin-durum" id="durum-B">Beklemede</span>
        </div>
    </div>
`;
binaElementi.appendChild(katman);


// ==========================================================
// 3) KABİN İÇ PANELLERİNİ OLUŞTURMA
// Her kabin (A ve B) için, tüm katları temsil eden bir tuş takımı
// üretiyoruz. Aynı fonksiyonu iki kere çağırarak kod tekrarından kaçınıyoruz.
// ==========================================================

/**
 * Belirtilen kabin harfi için (örn. 'A' veya 'B') iç paneldeki
 * kat butonlarını üretip ilgili konteynere ekler.
 */
function panelOlustur(kabinHarfi) {
    const konteyner = document.getElementById(`panel-butonlar-${kabinHarfi}`);

    for (let kat = 0; kat < KAT_SAYISI; kat++) {
        const buton = document.createElement('button');
        buton.className = 'kat-numara-btn';
        buton.id = `panel-${kabinHarfi}-${kat}`;
        buton.textContent = kat;
        // onclick'i doğrudan JS'ten bağlıyoruz (HTML'de yazmak zorunda değiliz)
        buton.onclick = () => kabinYolla(kabinHarfi, kat);
        konteyner.appendChild(buton);
    }
}

panelOlustur('A');
panelOlustur('B');
gorselDurumuGuncelle('A');
gorselDurumuGuncelle('B');


// ==========================================================
// 4) GELİŞMİŞ ASANSÖR KONTROL SİSTEMİ
// Kapasite, kuyruk, gerçekçi süre ve kapı bekleme davranışı burada çalışır.
// ==========================================================

function bekle(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function bekleyenGuncelle(kat) {
    document.getElementById(`bekleyen-${kat}`).textContent = bekleyenSayilar[kat];
}

function aktifCagriVarMi(kat) {
    return aktifCagrilar[kat].yukari !== null || aktifCagrilar[kat].asagi !== null;
}

function aktifCagriYonleri(kat, kabinHarfi = null) {
    return ['yukari', 'asagi'].filter(yon => {
        const atananKabin = aktifCagrilar[kat][yon];
        return kabinHarfi ? atananKabin === kabinHarfi : atananKabin !== null;
    });
}

function cagrilariSondur(kat, yonler = ['yukari', 'asagi']) {
    yonler.forEach(yon => {
        aktifCagrilar[kat][yon] = null;
        document.getElementById(`${yon}-${kat}`).classList.remove('aktif');
    });
}

function gorselDurumuGuncelle(kabinHarfi) {
    const kabin = kabinler[kabinHarfi];
    const kabinElementi = document.getElementById(`asansor-${kabinHarfi}`);
    const icSensor = document.getElementById(`ic-${kabinHarfi}`);
    const durumYazisi = document.getElementById(`durum-${kabinHarfi}`);
    const panelKonteyner = document.getElementById(`panel-butonlar-${kabinHarfi}`);

    if (!kabinElementi || !icSensor || !durumYazisi || !panelKonteyner) return;

    icSensor.textContent = `İç: ${kabin.kisi}/${KABIN_KAPASITESI}`;
    durumYazisi.textContent = kabin.durum;

    kabinElementi.classList.toggle('dolu', kabin.kisi >= KABIN_KAPASITESI);
    kabinElementi.classList.toggle('hareketli', kabin.hareketEdiyor);
    kabinElementi.classList.toggle('kapi-acik', kabin.durum === 'Kapı açık');

    panelKonteyner.querySelectorAll('.kat-numara-btn').forEach(btn => {
        btn.classList.remove('aktif');
    });

    hedefKatlari(kabin).forEach(kat => {
        const hedefButonu = document.getElementById(`panel-${kabinHarfi}-${kat}`);
        if (hedefButonu) hedefButonu.classList.add('aktif');
    });
}

function hedefKatlari(kabin) {
    return Object.keys(kabin.hedefYolcular).map(Number);
}

function hedefYolcuSayisi(kabin, kat) {
    return kabin.hedefYolcular[kat] || 0;
}

function toplamHedefliYolcu(kabin) {
    return Object.values(kabin.hedefYolcular).reduce((toplam, adet) => toplam + adet, 0);
}

function hedefYolcuEkle(kabin, kat, adet = 1) {
    if (kat === null || adet <= 0) return;

    kabin.hedefYolcular[kat] = hedefYolcuSayisi(kabin, kat) + adet;
}

function hedefYolcuSil(kabin, kat) {
    delete kabin.hedefYolcular[kat];
}

function hedefAraligi(binisKati, yon) {
    if (yon === 'yukari' && binisKati < KAT_SAYISI - 1) {
        return { min: binisKati + 1, max: KAT_SAYISI - 1 };
    }

    if (yon === 'asagi' && binisKati > 0) {
        return { min: 0, max: binisKati - 1 };
    }

    return null;
}

function rastgeleHedefSec(binisKati, yon) {
    const aralik = hedefAraligi(binisKati, yon);
    if (!aralik) return null;

    return Math.floor(Math.random() * (aralik.max - aralik.min + 1)) + aralik.min;
}

function kabininGidisYonu(kabin) {
    if (kabin.kuyruk.length === 0) return null;

    const sonHedef = kabin.kuyruk[kabin.kuyruk.length - 1];
    if (sonHedef > kabin.kat) return 'yukari';
    if (sonHedef < kabin.kat) return 'asagi';
    return null;
}

function kuyruguSirala(kabin) {
    const yon = kabininGidisYonu(kabin);
    if (!yon) return;

    const sabitHedef = kabin.hareketEdiyor ? kabin.kuyruk[0] : null;
    const siralanacakHedefler = kabin.hareketEdiyor ? kabin.kuyruk.slice(1) : kabin.kuyruk;

    if (yon === 'yukari') {
        siralanacakHedefler.sort((a, b) => a - b);
    } else {
        siralanacakHedefler.sort((a, b) => b - a);
    }

    kabin.kuyruk = kabin.hareketEdiyor ? [sabitHedef, ...siralanacakHedefler] : siralanacakHedefler;
}

function kuyrugaEkle(kabinHarfi, kat) {
    const kabin = kabinler[kabinHarfi];

    if (!kabin.kuyruk.includes(kat)) {
        kabin.kuyruk.push(kat);
        kuyruguSirala(kabin);
    }

    asansorDongusunuBaslat(kabinHarfi);
    gorselDurumuGuncelle(kabinHarfi);
}

function bekleyenDegistir(kat, miktar) {
    bekleyenSayilar[kat] = Math.max(0, bekleyenSayilar[kat] + miktar);
    bekleyenGuncelle(kat);
}

function cagriYap(kat, yon) {
    if (aktifCagrilar[kat][yon] !== null) {
        return;
    }

    document.getElementById(`${yon}-${kat}`).classList.add('aktif');

    const tersYon = yon === 'yukari' ? 'asagi' : 'yukari';
    const tersYondeAtananKabin = aktifCagrilar[kat][tersYon];
    let secilenKabin = enYakinKabiniBul(kat, yon);

    if (tersYondeAtananKabin !== null) {
        const digerKabin = tersYondeAtananKabin === 'A' ? 'B' : 'A';
        if (kabinler[digerKabin].kisi < KABIN_KAPASITESI) {
            secilenKabin = digerKabin;
        }
    }

    aktifCagrilar[kat][yon] = secilenKabin;
    kuyrugaEkle(secilenKabin, kat);
}

function enYakinKabiniBul(hedefKat, yon = null) {
    const puanlar = Object.values(kabinler).map(kabin => {
        const mesafe = Math.abs(kabin.kat - hedefKat);
        const kuyrukYuku = kabin.kuyruk.length * 2;
        const dolulukCezasi = kabin.kisi >= KABIN_KAPASITESI ? 100 : kabin.kisi;
        const hareketCezasi = kabin.hareketEdiyor ? 1 : 0;
        const gidisYonu = kabininGidisYonu(kabin);
        const ayniYondeUygun =
            yon &&
            gidisYonu === yon &&
            kabin.kisi < KABIN_KAPASITESI &&
            (
                (yon === 'yukari' && hedefKat >= kabin.kat) ||
                (yon === 'asagi' && hedefKat <= kabin.kat)
            );
        const rotaAvantaji = ayniYondeUygun ? -6 : 0;

        return {
            harf: kabin.harf,
            puan: mesafe + kuyrukYuku + dolulukCezasi + hareketCezasi + rotaAvantaji
        };
    });

    puanlar.sort((a, b) => a.puan - b.puan);
    return puanlar[0].harf;
}

function icPanelHedefEkle(kabinHarfi, kat) {
    const kabin = kabinler[kabinHarfi];
    const atanmamisYolcu = Math.max(0, kabin.kisi - toplamHedefliYolcu(kabin));

    if (atanmamisYolcu > 0) {
        hedefYolcuEkle(kabin, kat, atanmamisYolcu);
    }

    kuyrugaEkle(kabinHarfi, kat);
    gorselDurumuGuncelle(kabinHarfi);
}

function kabinYolla(kabinHarfi, kat) {
    icPanelHedefEkle(kabinHarfi, kat);
}

async function asansorDongusunuBaslat(kabinHarfi) {
    const kabin = kabinler[kabinHarfi];

    if (kabin.hareketEdiyor) {
        return;
    }

    kabin.hareketEdiyor = true;

    while (kabin.kuyruk.length > 0) {
        const hedefKat = kabin.kuyruk[0];

        if (hedefKat !== kabin.kat) {
            const mesafe = Math.abs(kabin.kat - hedefKat);
            const hareketSuresi = Math.max(1, mesafe) * KAT_BASI_SURE;
            const kabinElementi = document.getElementById(`asansor-${kabinHarfi}`);

            kabin.durum = `${hedefKat}. kata gidiyor`;
            gorselDurumuGuncelle(kabinHarfi);

            kabinElementi.style.transitionDuration = `${hareketSuresi}ms`;
            kabinElementi.style.bottom = `${hedefKat * KAT_YUKSEKLIGI}px`;

            await bekle(hareketSuresi);
            kabin.kat = hedefKat;
            kabinKatlari[kabinHarfi] = hedefKat;
        }

        await kataServisVer(kabinHarfi, hedefKat);
        kabin.kuyruk.shift();
        gorselDurumuGuncelle(kabinHarfi);
    }

    kabin.hareketEdiyor = false;
    kabin.durum = 'Beklemede';
    gorselDurumuGuncelle(kabinHarfi);
}

async function kataServisVer(kabinHarfi, kat) {
    const kabin = kabinler[kabinHarfi];

    kabin.durum = 'Kapı açık';
    gorselDurumuGuncelle(kabinHarfi);

    const inenKisi = hedefYolcuSayisi(kabin, kat);

    if (inenKisi > 0) {
        kabin.kisi = Math.max(0, kabin.kisi - inenKisi);
        hedefYolcuSil(kabin, kat);
        gorselDurumuGuncelle(kabinHarfi);
        await bekle(YOLCU_ISLEM_SURESI);
    } else {
        hedefYolcuSil(kabin, kat);
    }

    const servisYonleri = aktifCagriYonleri(kat, kabinHarfi);
    const yolcuYonu = servisYonleri.find(yon => hedefAraligi(kat, yon) !== null);

    if (yolcuYonu && bekleyenSayilar[kat] > 0) {
        const bosKapasite = KABIN_KAPASITESI - kabin.kisi;
        const binecekKisi = Math.min(bosKapasite, bekleyenSayilar[kat]);

        if (binecekKisi > 0) {
            bekleyenSayilar[kat] -= binecekKisi;
            kabin.kisi += binecekKisi;
            bekleyenGuncelle(kat);

            kabin.durum = 'Hedef atanıyor';
            gorselDurumuGuncelle(kabinHarfi);
            await bekle(HEDEF_ATAMA_SURESI);

            for (let i = 0; i < binecekKisi; i++) {
                const hedefKat = rastgeleHedefSec(kat, yolcuYonu);
                hedefYolcuEkle(kabin, hedefKat, 1);
                kuyrugaEkle(kabinHarfi, hedefKat);
            }

            gorselDurumuGuncelle(kabinHarfi);
            await bekle(YOLCU_ISLEM_SURESI);
        }
    }

    if (servisYonleri.length > 0 && bekleyenSayilar[kat] === 0) {
        cagrilariSondur(kat, servisYonleri);
    } else if (servisYonleri.length > 0) {
        servisYonleri.forEach(yon => {
            const yeniKabin = enYakinKabiniBul(kat, yon);
            aktifCagrilar[kat][yon] = yeniKabin;
            kuyrugaEkle(yeniKabin, kat);
        });
    }

    if (!aktifCagriVarMi(kat)) {
        cagrilariSondur(kat);
    } else {
        ['yukari', 'asagi'].forEach(yon => {
            if (aktifCagrilar[kat][yon] === kabinHarfi && hedefAraligi(kat, yon) === null) {
                cagrilariSondur(kat, [yon]);
            }
        });
    }

    gorselDurumuGuncelle(kabinHarfi);
    await bekle(KAPI_BEKLEME_SURESI);
}
