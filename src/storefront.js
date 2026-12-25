import { products } from './data.js';
import { cardHTML } from './cards.js';

export function initStorefront() {
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const header = $('.header');
  const desktop = matchMedia('(min-width: 701px)');
  function closeMenus() {
    $$('.mega-panel').forEach(panel => { panel.hidden = true; });
    $$('[data-menu]').forEach(b => b.setAttribute('aria-expanded', 'false'));
    $('#mobile-menu').hidden = true;
    $('#mobile-menu-button').setAttribute('aria-expanded', 'false');
  }
  function setSearchOpen(open) {
    closeMenus(); $('#search-panel').hidden = !open;
    $('#focus-search').setAttribute('aria-expanded', String(open));
    if (open) $('#search').focus();
  }
  function openMenu(name) {
    closeMenus(); $('#search-panel').hidden = true;
    $('#focus-search').setAttribute('aria-expanded', 'false');
    $(`#menu-${name}`).hidden = false;
    $(`[data-menu="${name}"]`).setAttribute('aria-expanded', 'true');
  }
  $$('[data-menu]').forEach(b => {
    b.addEventListener('click', () => openMenu(b.dataset.menu));
    b.addEventListener('pointerenter', e => { if (desktop.matches && e.pointerType === 'mouse') openMenu(b.dataset.menu); });
  });
  header.addEventListener('pointerleave', e => { if (desktop.matches && e.pointerType === 'mouse') closeMenus(); });
  header.addEventListener('focusout', e => { if (e.relatedTarget && !header.contains(e.relatedTarget)) closeMenus(); });
  document.addEventListener('click', e => { if (!header.contains(e.target)) { closeMenus(); setSearchOpen(false); } });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
      const focusedMenu = $('[data-menu][aria-expanded="true"]');
      const searchWasOpen = !$('#search-panel').hidden;
      const mobileWasOpen = !$('#mobile-menu').hidden;
      closeMenus(); setSearchOpen(false);
      if (focusedMenu) focusedMenu.focus(); else if (searchWasOpen) $('#focus-search').focus(); else if (mobileWasOpen) $('#mobile-menu-button').focus();
    }
  });
  $('#focus-search').addEventListener('click', () => setSearchOpen($('#search-panel').hidden));
  $('#close-search').addEventListener('click', () => { setSearchOpen(false); $('#focus-search').focus(); });
  $('#mobile-menu-button').addEventListener('click', () => {
    const open = $('#mobile-menu').hidden;
    setSearchOpen(false); $('#mobile-menu').hidden = !open;
    $('#mobile-menu-button').setAttribute('aria-expanded', String(open));
  });
  desktop.addEventListener('change', closeMenus);
  const hero = $('.campaign-hero');
  const slides = $$('[data-slide]');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let slide = 0, slideTimer, hovered = false, focused = false;
  let autoplayEnabled = !reducedMotion.matches;
  function stopAutoplay() { window.clearInterval(slideTimer); }
  function syncAutoplay() {
    stopAutoplay();
    if (autoplayEnabled && slides.length > 1 && !hovered && !focused && !document.hidden) {
      slideTimer = window.setInterval(() => showSlide(slide + 1), 5000);
    }
  }
  function showSlide(index) {
    slide = (index + slides.length) % slides.length;
    slides.forEach(el => { el.hidden = Number(el.dataset.slide) !== slide; });
    $$('[data-slide-to]').forEach(b => { const active = Number(b.dataset.slideTo) === slide; b.classList.toggle('active', active); b.setAttribute('aria-pressed', String(active)); });
  }
  function selectSlide(index) { showSlide(index); syncAutoplay(); }
  $$('[data-slide-to]').forEach(b => b.addEventListener('click', () => selectSlide(Number(b.dataset.slideTo))));
  hero.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { hovered = true; syncAutoplay(); } });
  hero.addEventListener('pointerleave', () => { hovered = false; syncAutoplay(); });
  hero.addEventListener('focusin', () => { focused = true; syncAutoplay(); });
  hero.addEventListener('focusout', e => { focused = hero.contains(e.relatedTarget); syncAutoplay(); });
  document.addEventListener('visibilitychange', syncAutoplay);
  reducedMotion.addEventListener('change', e => { autoplayEnabled = !e.matches; syncAutoplay(); });
  window.addEventListener('pagehide', stopAutoplay);
  window.addEventListener('pageshow', syncAutoplay);
  syncAutoplay();
  let arrivalAudience = 'all';
  const featured = () => products.filter(p => p.active !== false && p.photo).sort((a, b) => b.createdAt - a.createdAt);
  function renderArrivals(audience) {
    arrivalAudience = audience;
    const arrivals = featured().filter(p => p.isNew && (audience === 'all' || p.audience === audience || p.audience === 'unisex'));
    $('#new-rail').innerHTML = arrivals.length ? arrivals.map(p => cardHTML(p)).join('') : '<p class="rail-empty">Chưa có hàng mới trong danh mục này.</p>';
    $('#new-rail').scrollLeft = 0;
    $$('[data-arrival]').forEach(b => { const active = b.dataset.arrival === audience; b.classList.toggle('active', active); b.setAttribute('aria-pressed', String(active)); });
  }
  $$('[data-arrival]').forEach(b => b.addEventListener('click', () => renderArrivals(b.dataset.arrival)));
  $$('[data-rail]').forEach(b => b.addEventListener('click', () => {
    const rail = $(`#${b.dataset.rail}`);
    rail.scrollBy({ left: rail.clientWidth * .8 * Number(b.dataset.direction), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }));
  function refreshProducts() {
    const sale = featured().filter(p => p.originalPrice > p.price);
    $('#sale-rail').innerHTML = sale.map(p => cardHTML(p)).join('');
    $('.flash-section').hidden = !sale.length;
    renderArrivals(arrivalAudience);
  }
  refreshProducts();
  return { closeMenus, setSearchOpen, refreshProducts };
}
