# STORMEO Anim

Generická GSAP animační vrstva pro STORMEO weby stavěné v Bricks Builderu. Jeden plugin, stejný na každém webu — animace se řídí **marker třídami**, které přiřazuješ elementům v Bricks class pickeru.

## Instalace

1. Stáhni poslední release a nahraj do `wp-content/plugins/stormeo-anim/` (nebo nainstaluj do default staging setupu — klony ho zdědí).
2. Aktivuj. Aktivace automaticky založí marker třídy v Bricks global classes.
3. Updaty chodí z GitHub releases samy (plugin-update-checker, kontrola každé 2 h) — plugin si sám zapíná WP auto-update, takže se nová verze nainstaluje bez kliknutí, jakmile ji WP cron uvidí (typicky do pár hodin od release).

## Marker třídy

V Bricks třídy nenesou žádné styly — jsou to markery pro engine. Potřebné CSS (hover-dim, marquee, kenburns, lines) vkládá plugin inline do `<head>`.

| Třída | Efekt |
|---|---|
| `anim-up` | fade + posun zdola (výchozí reveal) |
| `anim-fade` | čistý fade |
| `anim-left` / `anim-right` | fade + posun ze strany |
| `anim-zoom` | fade + jemný zoom |
| `anim-stagger` | **na rodiče** — přímé děti se odkryjí kaskádou (děti třídy nepotřebují) |
| `anim-mask` | **na rodiče** — děti vyjedou zpod masky (overflow hidden dodá engine) |
| `anim-lines` | **na nadpis** — text vyjede po řádcích zpod ořezu, bez ručních `<span>`; po dojetí se vrátí do původní podoby |
| `anim-line` | dokreslení linky zleva (scaleX 0→1) |
| `anim-count` | číselný counter — text „120+" se dopočítá od nuly |
| `anim-kenburns` | **na obrázek nebo jeho rámeček** — pomalé přiblížení 1 → 1,08 s mírným posunem, jednou po vstupu do okna (10 s) |
| `anim-scrollzoom` | **na obrázek nebo jeho rámeček** — měřítko podle průchodu oknem 1,15 → 1; `data-dir="out"` opačně 1 → 1,15 |
| `anim-marquee` | **na rodiče seznamu** — nekonečný vodorovný pás; plugin obsah sám zdvojí (kopie `aria-hidden`), při hoveru, fokusu a mimo okno stojí. `data-speed` = rychlost v px/s (výchozí 50), `data-dir="right"` = opačný směr |
| `anim-hover-dim` | **na rodiče seznamu nebo mřížky** — hover nebo fokus z klávesnice na položce ztlumí ostatní (opacity + desaturace). Čisté CSS, vidět i v builderu |

Modifikátory (kombinuj s markerem): `anim-fast` (0,8 s) · `anim-slow` (2,2 s) · `anim-d1/d2/d3` (zpoždění 0,12/0,24/0,36 s). U `anim-kenburns` znamená `anim-fast` 8 s a `anim-slow` 12 s.

Atributy `data-speed` a `data-dir` nastavíš v Bricks přes *Attributes* elementu.

## Pohybové tokeny

Délku a křivku animací si web nastaví jednou globálně CSS proměnnými na `:root` (v Core Frameworku), nikde per prvek. Bez nich platí výchozí hodnoty, stejné jako ve verzích do 1.3.0.

| Proměnná | Výchozí | Co řídí |
|---|---|---|
| `--anim-duration` | `1.5s` | délka revealů, kaskády, masky, lines a linky |
| `--anim-duration-fast` / `--anim-duration-slow` | `0.8s` / `2.2s` | modifikátory `anim-fast` / `anim-slow`; slow i délka counteru; fast/2 přechod hover-dim |
| `--anim-ease` | ekvivalent `power2.out` | křivka všech revealů, masky a lines (bez tokenu má maska a lines `power3.out`) a přechodu hover-dim |
| `--anim-stagger` | `0.1s` | rozestup v kaskádě (maska a lines × 0,8, dávka revealů × 1,2) |
| `--anim-distance` | `36px` | posun revealu zdola (zleva/zprava × 4/3, kaskáda × 7/9) |

- Čas v `s` nebo `ms`, vzdálenost v `px` nebo `rem`. Jiný zápis (calc, clamp) engine ignoruje a použije výchozí hodnotu.
- `--anim-ease` piš v CSS syntaxi (`cubic-bezier(.16,1,.3,1)`, `ease-out`) — pak platí v enginu i v CSS efektech. Engine bere i název GSAP easu (`expo.out`), CSS efekty ho ale neznají a použijí `ease`.
- Engine čte tokeny jednou při načtení stránky.

## Pravidla použití

- **Grid/seznam = `anim-stagger` na wrapper**, ne `anim-up` na každou kartu.
- **Hero H1 a LCP obrázek reveal markery (včetně `anim-lines`) NIKDY nedostávají** — Google čeká na vykreslení LCP; hero řeší bespoke vrstva, která běží okamžitě po loadu. `anim-kenburns` a `anim-scrollzoom` na hero obrázku smějí: nic neskrývají, jen mění měřítko.
- **Rámeček obrázku:** `anim-kenburns` a `anim-scrollzoom` na rámečku (div s obrázkem) rámeček samy oříznou. Na samotném `<img>` musí mít rodič `overflow: hidden`. Efekty mění vlastnosti `scale` a `translate`, takže se nebijí s hover transformací (`transform`) obrázku z CSS. Obrázek na pozadí (background-image) nepodporují.
- **Marquee:** rodič se po startu přepne na řádek bez zalomení (flex, nowrap, overflow hidden), bez JS a při reduced-motion zůstává původní layout. Položky potřebují vlastní šířku (Bricks Block má `width: 100%` — nastav auto nebo pevnou). Kopie nesou `aria-hidden` a jejich odkazy jsou mimo Tab; kopie si ponechají ID prvků, aby na ně platily styly Bricks. Uvnitř marquee nepoužívej reveal markery a skrytí na breakpointu dej na obal, ne na prvek s `anim-marquee`. Líně načítané obrázky v pásu se při přiblížení do okna načtou hned.
- **Lines:** rozdělí text na slova s ořezem (předložka spojená pevnou mezerou zůstane se slovem), řádky určí až při spuštění podle skutečného zalomení. Po dojetí vrátí text do původní podoby — během animace se ztrácí vyrovnání (kerning) mezi slovy, takže slovo za interpunkcí může na konci poskočit o pár px. Nekombinuj s gradientním textem (`background-clip: text`).
- Skrývání probíhá **jen přes JS** (`gsap.set`) — bez JS je obsah normálně viditelný (SEO, přístupnost). Proti záblesku obsahu před startem enginu (studená cache) plugin vkládá do `<head>` pre-paint skrytí (`html.sa-prehide` + inline CSS) s failsafe timeoutem 4 s — když se engine nenastartuje, obsah se odkryje sám.
- Skrývá se **jen průhledností** (`opacity`, ne `visibility`) — obsah pod ohybem zůstává ve stromu přístupnosti a fokus z klávesnice ho odhalí hned. Po animaci engine inline styly uklidí, takže hover a posuny z CSS tříd fungují. Marker `anim-*` a bespoke animaci transformací v `custom.js` nekombinuj na jednom prvku.
- `ScrollTrigger.refresh()` běží jen v klidu (ne během scrollu a doteku) — na mobilu by jinak utnul setrvačnost. Na iOS nová stránka bez kotvy vždy začíná nahoře.
- **Optimalizační pluginy:** inline pre-hide skript (`id="stormeo-anim-prehide-js"`) se nesmí odkládat ani zpožďovat. Nese `data-no-optimize`, `data-no-defer` a `data-cfasync="false"`. Ve **FlyingPress** přidej `stormeo-anim` do vyloučení u *Defer JavaScript* i *Delay JavaScript* (jinak se skript spustí až po vykreslení a pre-hide proti záblesku nefunguje); engine (`stormeo-anim.js`) odkládat lze.
- `prefers-reduced-motion: reduce` → žádné animace, žádné skrývání; marquee stojí v původním layoutu, kenburns a scrollzoom nic nedělají, hover-dim ztlumí bez přechodu.
- **Builder:** engine se v Bricks builderu nenačítá (pohyb a skrývání by překážely při editaci). CSS pluginu ano — `anim-hover-dim` je vidět už v náhledu, ostatní efekty jen na frontendu.
- Bricks AJAX (query filtry, stránkování, popupy, akordeony, taby) — engine poslouchá Bricks eventy a nové/odkryté uzly doanimuje; obsah nikdy nezůstane schovaný.

## Bespoke vrstva webu

Choreografie vázaná na konkrétní design (hero timeline, pinovaný horizontální scroll, parallaxy) do marker tříd nepatří. Patří do **`{child-theme}/anim/custom.js`** — plugin ho automaticky načte po enginu (s `filemtime` verzí). GSAP + ScrollTrigger jsou v té chvíli registrované a k dispozici.

## Verzování

Semver, změny v [CHANGELOG.md](CHANGELOG.md). Release na GitHubu = update nabídnutý ve wp-adminu všech webů.
