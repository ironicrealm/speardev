'use strict';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const scenes = $$('#scenes img');
const scene = 0;

$$('[data-join]').forEach(button => button.onclick = () => $('#access').showModal());
$$('dialog').forEach(dialog => dialog.addEventListener('click', e => {
  const box = dialog.getBoundingClientRect();
  if (e.target === dialog && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)) dialog.close();
}));

const links = $$('nav a');
const sections = links.map(a => $(a.hash));
function highlight() {
  $('header').classList.toggle('solid', scrollY > 26 || $('nav').classList.contains('open'));
  const last = scrollY + innerHeight >= document.documentElement.scrollHeight-3;
  let active = Math.max(0, ...sections.map((el,i) => !el.hidden && el.getBoundingClientRect().top <= innerHeight * .42 ? i : -1));
  if (last) active = sections.length-1;
  links.forEach((link,i) => {
    if (i===active) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  });
}
function menu(open) {
  $('nav').classList.toggle('open',open);
  $('#menu').setAttribute('aria-expanded',String(open));
  highlight();
}
$('#menu').onclick = () => menu(!$('nav').classList.contains('open'));
document.addEventListener('click',e => { if (!e.target.closest('#menu') && $('nav').classList.contains('open')) menu(false); });
document.addEventListener('keydown',e => { if (e.key==='Escape' && $('nav').classList.contains('open')) {menu(false);$('#menu').focus();} });
window.addEventListener('scroll',highlight,{passive:true});
window.addEventListener('resize',()=>menu(false));
highlight();
