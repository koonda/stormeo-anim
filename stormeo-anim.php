<?php
/**
 * Plugin Name:       STORMEO Anim
 * Plugin URI:        https://github.com/koonda/stormeo-anim
 * Description:       Generická GSAP animační vrstva pro STORMEO weby (Bricks). Marker třídy anim-* přiřazuješ v class pickeru; bespoke choreografie webu patří do {child-theme}/anim/custom.js.
 * Version:           1.4.0
 * Author:            STORMEO
 * Author URI:        https://stormeo.cz
 * License:           GPL-2.0-or-later
 * Requires at least: 6.0
 * Requires PHP:      7.4
 */

if (!defined('ABSPATH')) {
    exit;
}

define('STORMEO_ANIM_VERSION', '1.4.0');
define('STORMEO_ANIM_URL', plugin_dir_url(__FILE__));
define('STORMEO_ANIM_DIR', plugin_dir_path(__FILE__));

/**
 * Frontend enqueue. Engine nikdy v adminu ani v Bricks builderu (?bricks=run).
 *
 * CSS efektů (hover-dim, marquee, kenburns, lines) jde inline do <head> bez dalšího requestu
 * a načítá se i v builderu — hover-dim je čisté CSS, takže je vidět už v náhledu.
 */
add_action('wp_enqueue_scripts', function () {
    $css_file = STORMEO_ANIM_DIR . 'assets/stormeo-anim.css';
    if (is_readable($css_file)) {
        wp_register_style('stormeo-anim', false, [], STORMEO_ANIM_VERSION);
        wp_enqueue_style('stormeo-anim');
        wp_add_inline_style('stormeo-anim', (string) file_get_contents($css_file));
    }

    if (isset($_GET['bricks'])) {
        return;
    }

    wp_enqueue_script('stormeo-gsap', STORMEO_ANIM_URL . 'assets/gsap.min.js', [], '3.13.0', true);
    wp_enqueue_script('stormeo-gsap-st', STORMEO_ANIM_URL . 'assets/ScrollTrigger.min.js', ['stormeo-gsap'], '3.13.0', true);
    wp_enqueue_script('stormeo-anim', STORMEO_ANIM_URL . 'assets/stormeo-anim.js', ['stormeo-gsap-st'], STORMEO_ANIM_VERSION, true);

    // Bespoke vrstva webu: {child-theme}/anim/custom.js (hero timeline, pinované sekce, parallaxy…)
    $custom = get_stylesheet_directory() . '/anim/custom.js';
    if (file_exists($custom)) {
        wp_enqueue_script(
            'stormeo-anim-custom',
            get_stylesheet_directory_uri() . '/anim/custom.js',
            ['stormeo-anim'],
            (string) filemtime($custom),
            true
        );
    }
});

/**
 * Pre-paint skrytí markerů (anti-FOUC).
 *
 * Skrývání dělá jinak až JS (gsap.set) — na pomalé lince to znamená záblesk
 * obsahu před startem enginu. Inline skript v <head> proto přidá na <html>
 * třídu `sa-prehide` ještě před prvním vykreslením a CSS pod ní markery schová.
 *
 * Skrývá se jen průhledností (opacity), ne visibility — obsah zůstává ve stromu přístupnosti.
 * Inline skript nesmí optimalizační plugin odložit (FlyingPress, LiteSpeed, WP Rocket…): pak by
 * běžel až po prvním vykreslení a záblesk obsahu nezachytil. Atributy data-no-optimize/no-defer/
 * cfasync to většině optimalizátorů řeknou, ve FlyingPress navíc vyloučit „stormeo-anim“ (README).
 *
 * Pojistky (obsah NIKDY nezůstane schovaný):
 *   - bez JS se třída vůbec nepřidá → obsah viditelný
 *   - prefers-reduced-motion → třída se nepřidá
 *   - engine po initu třídu sundá (viz stormeo-anim.js)
 *   - failsafe: když se engine do 4 s nenastartuje, třídu sundá timeout
 */
add_action('wp_head', function () {
    if (isset($_GET['bricks'])) {
        return;
    }
    ?>
<style id="stormeo-anim-prehide">html.sa-prehide .anim-up,html.sa-prehide .anim-fade,html.sa-prehide .anim-left,html.sa-prehide .anim-right,html.sa-prehide .anim-zoom,html.sa-prehide .anim-line,html.sa-prehide .anim-stagger>*,html.sa-prehide .anim-mask>*,html.sa-prehide .anim-lines{opacity:0}</style>
<script id="stormeo-anim-prehide-js" data-no-optimize="1" data-no-defer="1" data-no-minify="1" data-cfasync="false">(function(){try{if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;var d=document.documentElement;d.classList.add('sa-prehide');window.stormeoAnimFailsafe=setTimeout(function(){d.classList.remove('sa-prehide')},4000);}catch(e){}})();</script>
    <?php
}, 1);

/**
 * Aktivace: založí marker třídy v Bricks global classes (idempotentně).
 * Třídy nenesou žádné styly v Bricks — jsou to markery pro engine a CSS pluginu,
 * díky registraci jsou ale k dispozici v Bricks class pickeru. Na webech s pluginem
 * z dřívější verze se nové markery objeví po reaktivaci (nebo je stačí napsat do pickeru).
 */
register_activation_hook(__FILE__, 'stormeo_anim_register_marker_classes');

function stormeo_anim_register_marker_classes() {
    $markers = [
        'anim-up', 'anim-fade', 'anim-left', 'anim-right', 'anim-zoom',
        'anim-stagger', 'anim-mask', 'anim-lines', 'anim-line', 'anim-count',
        'anim-kenburns', 'anim-scrollzoom', 'anim-marquee', 'anim-hover-dim',
        'anim-fast', 'anim-slow', 'anim-d1', 'anim-d2', 'anim-d3',
    ];

    $classes = get_option('bricks_global_classes', []);
    if (!is_array($classes)) {
        return; // Bricks není k dispozici / nečekaný stav — nesahat
    }

    $existing_names = array_column($classes, 'name');
    $existing_ids   = array_column($classes, 'id');
    $added = false;

    foreach ($markers as $name) {
        if (in_array($name, $existing_names, true)) {
            continue;
        }
        do {
            $id = substr(str_shuffle('abcdefghijklmnopqrstuvwxyz'), 0, 1)
                . substr(md5($name . wp_rand()), 0, 5);
        } while (in_array($id, $existing_ids, true));
        $existing_ids[] = $id;
        $classes[] = ['id' => $id, 'name' => $name, 'settings' => []];
        $added = true;
    }

    if ($added) {
        update_option('bricks_global_classes', $classes);
    }
}

/**
 * Auto-updaty z GitHub releases (plugin-update-checker).
 */
require STORMEO_ANIM_DIR . 'lib/plugin-update-checker/plugin-update-checker.php';

$stormeo_anim_update_checker = YahnisElsts\PluginUpdateChecker\v5\PucFactory::buildUpdateChecker(
    'https://github.com/koonda/stormeo-anim/',
    __FILE__,
    'stormeo-anim',
    2 // kontrola nové verze každé 2 h (default 12 h)
);
$stormeo_anim_update_checker->getVcsApi()->enableReleaseAssets();

/**
 * Auto-update bez kliknutí: GitHub release se nainstaluje sám, jakmile ho
 * WP cron (wp_update_plugins, ~2× denně) uvidí. Kombinace s 2h check
 * periodou PUC = release doteče na všechny weby typicky do pár hodin.
 */
add_filter('auto_update_plugin', function ($update, $item) {
    if (isset($item->plugin) && $item->plugin === plugin_basename(__FILE__)) {
        return true;
    }
    return $update;
}, 10, 2);
