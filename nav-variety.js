
(function(){var mech=document.currentScript.dataset.mech,cta=document.currentScript.dataset.cta;
document.body.classList.add('nav-mech-'+mech);
var panel=document.querySelector('.menu-panel,.menu,.mobile-menu,.mobilemenu,.menuBackdrop');
var burger=document.querySelector('.menu-button,.burger,.menu-btn,.hamburger,.menuBtn');
if(panel)panel.classList.add('nav-panel-varied');
if(burger)burger.classList.add('nav-burger-varied');
if(!panel||!burger)return;
var links=[].slice.call(panel.querySelectorAll('a[href]')).filter(function(a){return a.textContent.trim()&&!/mailto:/.test(a.href)});
var seen={},uniq=[];links.forEach(function(a){var t=a.textContent.trim().replace(/\s+/g,' ');if(!seen[t]){seen[t]=1;uniq.push(a)}});
if(uniq.length<2)return;
var nav=document.createElement('nav');nav.className='desk-nav-varied';nav.setAttribute('aria-label','Primary');
uniq.slice(0,4).forEach(function(a){var c=document.createElement('a');c.href=a.getAttribute('href');c.textContent=a.textContent.trim().replace(/[›→↗]$/,'').trim();nav.appendChild(c)});
if(uniq.length>4){var d=document.createElement('div');d.className='dnv-drop';var b=document.createElement('button');b.type='button';b.textContent='More';b.setAttribute('aria-haspopup','true');var m=document.createElement('div');m.className='dnv-menu';
uniq.slice(4,12).forEach(function(a){var c=document.createElement('a');c.href=a.getAttribute('href');c.innerHTML='<span></span><span aria-hidden="true">›</span>';c.firstChild.textContent=a.textContent.trim().replace(/[›→↗]$/,'').trim();m.appendChild(c)});
d.appendChild(b);d.appendChild(m);nav.appendChild(d)}
var last=uniq[0];var ctaA=document.createElement('a');ctaA.className='dnv-cta';ctaA.href=last.getAttribute('href');ctaA.textContent=cta;nav.appendChild(ctaA);
burger.parentNode.insertBefore(nav,burger);
})();
