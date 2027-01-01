// Navegación exclusivamente de presentación. No crea movimientos ni saldos.
export const OS_NAV = Object.freeze([
  {page:'hoy',href:'hoy.html',icon:'▥',label:'Hoy'},
  {page:'finanzas',href:'finanzas.html',icon:'≡',label:'Finanzas'},
  {page:'home',href:'home.html',icon:'⌂',label:'Hogar'},
  {page:'wallet',href:'wallet.html',icon:'◉',label:'Cuentas'},
  {page:'admin',href:'admin.html',icon:'▶',label:'Trabajo'}
].map(Object.freeze));
export function osNavSection(page){
  if(page==='goals')return 'hoy';
  return ['index','finanzas','ingresos','gastos','deudas','captures','historial','calendar','stats','inteligencia'].includes(page)?'finanzas':page;
}
export function renderOSNavigation(){
  const nav=document.querySelector('.bottom-nav');if(!nav)return;
  const page=document.body.dataset.page,section=osNavSection(page);
  nav.replaceChildren(...OS_NAV.map(({page:key,href,icon,label})=>{
    const a=document.createElement('a');a.href=href;a.className='nav-link'+(section===key?' active':'');
    if(page===key)a.setAttribute('aria-current','page');else if(section===key)a.setAttribute('aria-current','location');
    const glyph=document.createElement('span');glyph.setAttribute('aria-hidden','true');glyph.textContent=icon;a.append(glyph,document.createTextNode(label));
    return a;
  }));
}
