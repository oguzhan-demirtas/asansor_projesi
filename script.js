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
const bekleyenYonSayilari = {};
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
        servisYonu: null,
        hareketEdiyor: false,
        durum: 'Beklemede'
    },
    B: {
        harf: 'B',
        kat: 1,
        kisi: 0,
        kuyruk: [],
        hedefYolcular: {},
        servisYonu: null,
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
    bekleyenYonSayilari[i] = { yukari: 0, asagi: 0 };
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
    if (i === 0) {
        satir.querySelector?.(`#asagi-${i}`)?.remove();
    }

    if (i === KAT_SAYISI - 1) {
        satir.querySelector?.(`#yukari-${i}`)?.remove();
    }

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

function yonBekleyenSayisi(kat, yon) {
    return bekleyenYonSayilari[kat][yon] || 0;
}

function toplamYonBekleyen(kat) {
    return yonBekleyenSayisi(kat, 'yukari') + yonBekleyenSayisi(kat, 'asagi');
}

function aktifBeklemeYonleri(kat, yeniYon = null) {
    return ['yukari', 'asagi'].filter(yon => {
        return (
            hedefAraligi(kat, yon) !== null &&
            (
                aktifCagrilar[kat][yon] !== null ||
                yon === yeniYon
            )
        );
    });
}

function rastgeleBol(toplam) {
    if (toplam <= 1) {
        return Math.random() < 0.5 ? 0 : toplam;
    }

    return Math.floor(Math.random() * (toplam - 1)) + 1;
}

function bekleyenYonleriniHazirla(kat, yeniYon = null) {
    const toplam = bekleyenSayilar[kat];
    const dagilim = bekleyenYonSayilari[kat];
    const yonler = aktifBeklemeYonleri(kat, yeniYon);

    if (toplam === 0 || yonler.length === 0) {
        dagilim.yukari = 0;
        dagilim.asagi = 0;
        return;
    }

    if (yonler.length === 1) {
        dagilim[yonler[0]] = toplam;
        dagilim[yonler[0] === 'yukari' ? 'asagi' : 'yukari'] = 0;
        return;
    }

    if (toplamYonBekleyen(kat) === toplam && dagilim.yukari > 0 && dagilim.asagi > 0) {
        return;
    }

    const yukariSayisi = rastgeleBol(toplam);
    dagilim.yukari = yukariSayisi;
    dagilim.asagi = toplam - yukariSayisi;
}

function bekleyenYonSayisiniAzalt(kat, yon, adet) {
    bekleyenYonSayilari[kat][yon] = Math.max(0, yonBekleyenSayisi(kat, yon) - adet);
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
        document.getElementById(`${yon}-${kat}`)?.classList.remove('aktif');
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

function atanmisCagriYonleri(kabinHarfi) {
    const yonler = [];

    for (let kat = 0; kat < KAT_SAYISI; kat++) {
        ['yukari', 'asagi'].forEach(yon => {
            if (aktifCagrilar[kat][yon] === kabinHarfi) {
                yonler.push(yon);
            }
        });
    }

    return yonler;
}

function hedeflerdeYonVarMi(kabin, yon) {
    return hedefKatlari(kabin).some(kat => {
        return yon === 'yukari' ? kat > kabin.kat : kat < kabin.kat;
    });
}

function kabinServisYonunuGuncelle(kabinHarfi, tercihYonu = null) {
    const kabin = kabinler[kabinHarfi];
    const atanmisYonler = atanmisCagriYonleri(kabinHarfi);

    if (
        kabin.servisYonu &&
        (
            atanmisYonler.includes(kabin.servisYonu) ||
            hedeflerdeYonVarMi(kabin, kabin.servisYonu)
        )
    ) {
        return;
    }

    if (tercihYonu) {
        kabin.servisYonu = tercihYonu;
        return;
    }

    if (atanmisYonler.length > 0) {
        kabin.servisYonu = atanmisYonler[0];
        return;
    }

    const yukariHedefVar = hedeflerdeYonVarMi(kabin, 'yukari');
    const asagiHedefVar = hedeflerdeYonVarMi(kabin, 'asagi');

    if (yukariHedefVar && !asagiHedefVar) {
        kabin.servisYonu = 'yukari';
    } else if (asagiHedefVar && !yukariHedefVar) {
        kabin.servisYonu = 'asagi';
    } else if (kabin.kuyruk.length === 0) {
        kabin.servisYonu = null;
    }
}

function kabininGidisYonu(kabin) {
    if (kabin.servisYonu) return kabin.servisYonu;
    if (kabin.kuyruk.length === 0) return null;

    const ilkHedef = kabin.kuyruk[0];
    if (ilkHedef > kabin.kat) return 'yukari';
    if (ilkHedef < kabin.kat) return 'asagi';
    return null;
}

function kabininFizikselYonu(kabin) {
    if (kabin.kuyruk.length === 0) return null;

    const ilkHedef = kabin.kuyruk[0];
    if (ilkHedef > kabin.kat) return 'yukari';
    if (ilkHedef < kabin.kat) return 'asagi';
    return null;
}

function kuyruguSirala(kabin) {
    const yon = kabininGidisYonu(kabin) || kabininFizikselYonu(kabin); //bug1 videosunun çözümü 
    if (!yon) return;               //const yon = kabininFizikselYonu(kabin) || kabininGidisYonu(kabin); normalde bu kod vardı!!!!

    if (yon === 'yukari') {
        kabin.kuyruk.sort((a, b) => a - b);
    } else {
        kabin.kuyruk.sort((a, b) => b - a);
    }
}

function kuyrugaEkle(kabinHarfi, kat) {
    const kabin = kabinler[kabinHarfi];

    if (!kabin.kuyruk.includes(kat)) {
        kabin.kuyruk.push(kat);
        kabinServisYonunuGuncelle(kabinHarfi);
        kuyruguSirala(kabin);
    }

    asansorDongusunuBaslat(kabinHarfi);
    gorselDurumuGuncelle(kabinHarfi);
}

function bekleyenDegistir(kat, miktar) {
    const eskiSayi = bekleyenSayilar[kat];
    bekleyenSayilar[kat] = Math.max(0, bekleyenSayilar[kat] + miktar);
    const fark = bekleyenSayilar[kat] - eskiSayi;

    if (fark > 0) {
        const yonler = aktifBeklemeYonleri(kat);

        if (yonler.length === 1) {
            bekleyenYonSayilari[kat][yonler[0]] += fark;
        } else if (yonler.length === 2) {
            const yukariEklenecek = rastgeleBol(fark);
            bekleyenYonSayilari[kat].yukari += yukariEklenecek;
            bekleyenYonSayilari[kat].asagi += fark - yukariEklenecek;
        }
    } else if (fark < 0) {
        let silinecek = Math.abs(fark);

        ['yukari', 'asagi'].forEach(yon => {
            const azalacak = Math.min(silinecek, yonBekleyenSayisi(kat, yon));
            bekleyenYonSayisiniAzalt(kat, yon, azalacak);
            silinecek -= azalacak;
        });
    }

    bekleyenGuncelle(kat);
}

function cagriYap(kat, yon) {
    if (hedefAraligi(kat, yon) === null) {
        return;
    }

    if (aktifCagrilar[kat][yon] !== null) {
        return;
    }

    document.getElementById(`${yon}-${kat}`)?.classList.add('aktif');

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
    bekleyenYonleriniHazirla(kat, yon);
    kabinServisYonunuGuncelle(secilenKabin, yon);
    kuyrugaEkle(secilenKabin, kat);
}

function kabinCagriyaUygunMu(kabin, hedefKat, yon) {
    if (kabin.kisi >= KABIN_KAPASITESI) return false;

    const fizikselYon = kabininFizikselYonu(kabin);

    if (fizikselYon) {
        const siradakiDurak = kabin.kuyruk[0];
        const rotaUstunde =
            fizikselYon === 'yukari'
                ? hedefKat >= kabin.kat && hedefKat <= siradakiDurak
                : hedefKat <= kabin.kat && hedefKat >= siradakiDurak;

        return rotaUstunde && fizikselYon === yon;
    }

    const gidisYonu = kabininGidisYonu(kabin);
    if (!gidisYonu) return true;
    if (gidisYonu !== yon) return false;

    return (
        (yon === 'yukari' && hedefKat >= kabin.kat) ||
        (yon === 'asagi' && hedefKat <= kabin.kat)
    );
}

function enYakinKabiniBul(hedefKat, yon = null) {
    const uygunKabinVar = Object.values(kabinler).some(kabin => {
        return !yon || kabinCagriyaUygunMu(kabin, hedefKat, yon);
    });

    const puanlar = Object.values(kabinler).map(kabin => {
        const mesafe = Math.abs(kabin.kat - hedefKat);
        const kuyrukYuku = kabin.kuyruk.length * 2;
        const dolulukCezasi = kabin.kisi >= KABIN_KAPASITESI ? 100 : kabin.kisi;
        const hareketCezasi = kabin.hareketEdiyor ? 1 : 0;
        const bostaAvantaj = !kabin.hareketEdiyor && kabin.kuyruk.length === 0 ? -1 : 0;
        const ayniYondeUygun = yon && kabinCagriyaUygunMu(kabin, hedefKat, yon);
        const rotaAvantaji = ayniYondeUygun ? -6 : 0;
        const yolUstuAvantaji = ayniYondeUygun && kabininFizikselYonu(kabin) ? -12 : 0;
        const tersYonCezasi = yon && uygunKabinVar && !ayniYondeUygun ? 100 : 0;

        return {
            harf: kabin.harf,
            puan: mesafe + kuyrukYuku + dolulukCezasi + hareketCezasi + bostaAvantaj + rotaAvantaji + yolUstuAvantaji + tersYonCezasi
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
        kabinServisYonunuGuncelle(kabinHarfi);
        kuyruguSirala(kabin);

        const hedefKat = kabin.kuyruk[0];

        if (hedefKat !== kabin.kat) {
            const sonrakiKat = kabin.kat + (hedefKat > kabin.kat ? 1 : -1);
            const kabinElementi = document.getElementById(`asansor-${kabinHarfi}`);

            kabin.durum = `${hedefKat}. kata gidiyor`;
            gorselDurumuGuncelle(kabinHarfi);

            kabinElementi.style.transitionDuration = `${KAT_BASI_SURE}ms`;
            kabinElementi.style.bottom = `${sonrakiKat * KAT_YUKSEKLIGI}px`;

            await bekle(KAT_BASI_SURE);
            kabin.kat = sonrakiKat;
            kabinKatlari[kabinHarfi] = sonrakiKat;
            continue;
        }

        await kataServisVer(kabinHarfi, hedefKat);
        if (kabin.kuyruk[0] === hedefKat) {
            kabin.kuyruk.shift();
        }
        kabinServisYonunuGuncelle(kabinHarfi);
        kuyruguSirala(kabin);
        gorselDurumuGuncelle(kabinHarfi);
    }

    kabin.hareketEdiyor = false;
    kabin.servisYonu = null;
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

    if (yolcuYonu && yonBekleyenSayisi(kat, yolcuYonu) > 0) {
        const bosKapasite = KABIN_KAPASITESI - kabin.kisi;
        const binecekKisi = Math.min(bosKapasite, yonBekleyenSayisi(kat, yolcuYonu));

        if (binecekKisi > 0) {
            bekleyenSayilar[kat] -= binecekKisi;
            bekleyenYonSayisiniAzalt(kat, yolcuYonu, binecekKisi);
            kabin.kisi += binecekKisi;
            kabin.servisYonu = yolcuYonu;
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

    if (servisYonleri.length > 0) {
        const bitenYonler = servisYonleri.filter(yon => yonBekleyenSayisi(kat, yon) === 0);
        const kalanYonler = servisYonleri.filter(yon => yonBekleyenSayisi(kat, yon) > 0);

        if (bitenYonler.length > 0) {
            cagrilariSondur(kat, bitenYonler);
        }

        kalanYonler.forEach(yon => {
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

// ==========================================================
// 5) ANA MENÜ -> OYUN GEÇİŞİ
// ==========================================================
const startBtn = document.getElementById('start-btn');
const menuScreen = document.getElementById('menu-screen');
const gameScreen = document.getElementById('game-screen');

startBtn.addEventListener('click', () => {
    menuScreen.classList.add('hidden');
    gameScreen.classList.remove('hidden');
});
