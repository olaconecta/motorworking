const STORAGE_KEY = 'motorworking-drivers';
const DEMO_DRIVERS = [
  { id:'joao-moto', name:'João do Corre', service:'Táxi / corrida', category:'taxi', whatsapp:'5511991112233', photo:'https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=900&q=80' },
  { id:'ana-entrega', name:'Ana Entrega', service:'Delivery de bike e moto', category:'delivery', whatsapp:'5511988887766', photo:'https://images.unsplash.com/photo-1558980664-10ea1c5c0c3d?auto=format&fit=crop&w=900&q=80' },
  { id:'roberto-frete', name:'Roberto Frete', service:'Frete pequeno e mutirão', category:'mutirao', whatsapp:'5511977776655', photo:'https://images.unsplash.com/photo-1517677208171-0bc6725a3e60?auto=format&fit=crop&w=900&q=80' },
  { id:'bia-doces', name:'Bia Doces', service:'Doces e produtos locais', category:'servico', whatsapp:'5511966665544', photo:'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?auto=format&fit=crop&w=900&q=80' },
  { id:'carlos-taxi', name:'Carlos na Área', service:'Táxi / corrida', category:'taxi', whatsapp:'5511955554433', photo:'https://images.unsplash.com/photo-1592840062661-6f7f7e94a4cb?auto=format&fit=crop&w=900&q=80' },
  { id:'luca-conserto', name:'Luca Conserta', service:'Conserto de celular', category:'servico', whatsapp:'5511944443322', photo:'https://images.unsplash.com/photo-1526738549149-8e07eca6c147?auto=format&fit=crop&w=900&q=80' }
];
const categoryNames = { taxi:'Táxi', delivery:'Delivery', mutirao:'Mutirão', servico:'Serviços' };
const grid = document.querySelector('#driver-grid');
const empty = document.querySelector('#empty-state');
const dialog = document.querySelector('#qr-dialog');
let selectedLink = '';
function getDrivers(){ try{return [...DEMO_DRIVERS, ...(JSON.parse(localStorage.getItem(STORAGE_KEY)) || [])]}catch{return DEMO_DRIVERS} }
function publicLink(driver){ return `${location.origin}${location.pathname}motorista/?slug=${encodeURIComponent(driver.id)}`; }
function passengerLink(driver){ return `${location.origin}${location.pathname}cadastro-passageiro/?referente=${encodeURIComponent(driver.id)}&servico=${encodeURIComponent(driver.service)}`; }
function safe(text){return String(text || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));}
function render(filter='todos'){
 const drivers=getDrivers().filter(d => filter==='todos' || d.category===filter);
 grid.innerHTML=drivers.map(d => `<article class="driver-card"><img class="driver-photo" src="${safe(d.photo)}" alt="Veículo de ${safe(d.name)}" loading="lazy"><div class="driver-info"><span class="driver-category">${categoryNames[d.category] || 'Motorista'}</span><h3>${safe(d.name)}</h3><p>${safe(d.service)}</p><a class="driver-contact" href="${publicLink(d)}" target="_blank" rel="noopener">Abrir vitrine <span>↗</span></a><a class="driver-contact" href="${passengerLink(d)}" target="_blank" rel="noopener">Cadastre-se como passageiro <span>↗</span></a><button class="driver-contact qr-trigger" data-id="${safe(d.id)}" type="button">Gerar os 2 QR codes <span>▣</span></button></div></article>`).join('');
 empty.hidden=drivers.length>0;
 grid.querySelectorAll('.qr-trigger').forEach(btn => btn.addEventListener('click', () => openQr(getDrivers().find(d => d.id===btn.dataset.id))));
}
function openQr(driver){ if(!driver || typeof QRCode==='undefined') return showToast('Gerador de QR carregando — tente de novo.'); const passenger=passengerLink(driver); const showcase=publicLink(driver); selectedLink=passenger; document.querySelector('#qrcode-passenger').innerHTML=''; document.querySelector('#qrcode-showcase').innerHTML=''; new QRCode(document.querySelector('#qrcode-passenger'),{text:passenger,width:150,height:150,colorDark:'#18231f',colorLight:'#fffdf8'}); new QRCode(document.querySelector('#qrcode-showcase'),{text:showcase,width:150,height:150,colorDark:'#18231f',colorLight:'#fffdf8'}); document.querySelector('#passenger-link').href=passenger; document.querySelector('#showcase-link').href=showcase; document.querySelector('#qr-caption').textContent=`Links de ${driver.name} · QR 1 cadastra, QR 2 apresenta`; dialog.showModal(); }
function showToast(message){const toast=document.querySelector('#toast');toast.textContent=message;toast.classList.add('show');setTimeout(()=>toast.classList.remove('show'),2800)}
document.querySelectorAll('.filter').forEach(button=>button.addEventListener('click',()=>{document.querySelector('.filter.active').classList.remove('active');button.classList.add('active');render(button.dataset.filter)}));
document.querySelectorAll('[data-close]').forEach(el=>el.addEventListener('click',()=>dialog.close()));
document.querySelector('#copy-link').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(selectedLink);showToast('Link copiado!');}catch{showToast(selectedLink)}});
document.querySelector('#share-button').addEventListener('click',async()=>{const share={title:'motorWorking',text:'Encontre um motorista parceiro no motorWorking.',url:location.href};if(navigator.share){try{await navigator.share(share)}catch{}}else{await navigator.clipboard?.writeText(location.href);showToast('Link copiado!')}});
document.querySelector('#driver-form').addEventListener('submit',async event=>{event.preventDefault();const form=event.target;const data=new FormData(form);const file=data.get('vehiclePhoto');let photo='https://images.unsplash.com/photo-1558980664-10ea1c5c0c3d?auto=format&fit=crop&w=900&q=80';if(file?.size) photo=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(file)});const id=`${data.get('name').toString().toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${Date.now().toString(36)}`;const driver={id,name:data.get('name'),service:document.querySelector('#service option:checked').textContent,category:data.get('service'),whatsapp:data.get('whatsapp').toString().replace(/\D/g,''),website:data.get('website'),sponsor:data.get('sponsor'),photo};const saved=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]');localStorage.setItem(STORAGE_KEY,JSON.stringify([...saved,driver]));form.reset();render();openQr(driver);document.querySelector('#motoristas').scrollIntoView({behavior:'smooth'});});
render();
