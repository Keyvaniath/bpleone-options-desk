(() => {
  const dd = [...document.querySelectorAll('.nav-dd > a')].map(a => a.innerText.trim());
  const opt = [...document.querySelectorAll('.nav-dd')].find(li => /Options/.test(li.innerText));
  const links = opt ? [...opt.querySelectorAll('.nav-dropdown a')].map(a => a.getAttribute('href')) : [];
  const active = [...document.querySelectorAll('.nav-links a.active')].map(a => a.innerText.trim());
  const r = document.querySelector('.navbar') && document.querySelector('.navbar').getBoundingClientRect();
  return { dd, links, active, navH: r ? Math.round(r.height) : null, overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth };
})()
