const nav = document.querySelector('.home-navigation');

async function loadNavigation() {
  const response = await fetch(new URL('../admin-navigation.html', import.meta.url));
  if (!response.ok) throw new Error('Navigation unavailable');
  const source = new DOMParser().parseFromString(await response.text(), 'text/html').querySelector('.home-navigation');
  if (!source) throw new Error('Navigation missing');
  const pathname = location.pathname;
  const active = [...source.querySelectorAll('a[href]')].find((link) => {
    const target = new URL(link.getAttribute('href'), location.href);
    return target.pathname === pathname && !target.hash;
  });
  if (active) {
    active.setAttribute('aria-current', 'page');
    active.classList.add('home-current');
    const group = active.closest('details');
    if (group) group.open = true;
  }
  nav.replaceChildren(...source.children);
}

loadNavigation().catch(() => {
  const notice = document.createElement('p');
  notice.textContent = 'تعذّر عرض القائمة. افتح لوحة الإدارة للمحاولة مرة أخرى.';
  nav.append(notice);
});
