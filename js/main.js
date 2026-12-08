const BASE_PATH = window.location.pathname.includes('/html/') ? '../' : './';
const CATEGORY_LABELS = {
 "premium-nuts":"Premium Nuts","dried-fruits":"Dried Fruits & Berries","edible-seeds":"Edible Seeds",
 "whole-spices":"Whole Spices","ground-spices":"Ground Spices & Blends","tea-collection":"The Tea Collection"
};
const BAG_STORAGE_KEY = "ohBag";
const REWARD_STORAGE_KEY = "ohRewardUnlocked";
const REWARD_POPUP_STORAGE_KEY = "ohRewardPopupShown";
const SESSION_FALLBACK_PREFIX = "ohPersistentFallback:";
const FREE_DELIVERY_THRESHOLD_CENTS = 200000;
let BAG = loadBag();
let rewardUnlocked = readPersistentValue(REWARD_STORAGE_KEY) === "1";
let rewardPopupShown = readPersistentValue(REWARD_POPUP_STORAGE_KEY) === "1";
let modalReturnFocus = null;
let modalPreviousOverflow = "";

function readPersistentValue(key) {
  const fallback = readSessionValue(SESSION_FALLBACK_PREFIX + key);
  if (fallback !== null) return fallback;
  try {
    const value = window.localStorage.getItem(key);
    if (value !== null) return value;
  } catch (error) {
    console.warn(`Unable to read ${key} from localStorage.`, error);
  }
  try {
    return window.sessionStorage.getItem(key);
  } catch (error) {
    console.warn(`Unable to read ${key} from sessionStorage.`, error);
    return null;
  }
}
function writePersistentValue(key, value) {
  const fallbackKey = SESSION_FALLBACK_PREFIX + key;
  let fallbackCurrent = false;
  try {
    window.sessionStorage.setItem(fallbackKey, value);
    fallbackCurrent = true;
  } catch (error) {
    console.warn(`Unable to persist ${key} in sessionStorage.`, error);
    const existingFallback = readSessionValue(fallbackKey);
    if (existingFallback === value) {
      fallbackCurrent = true;
    } else if (existingFallback !== null) {
      try {
        window.sessionStorage.removeItem(fallbackKey);
      } catch (clearError) {
        console.warn(`Unable to clear the stale session fallback for ${key}.`, clearError);
        return false;
      }
    }
  }
  try {
    window.localStorage.setItem(key, value);
  } catch (error) {
    console.warn(`Unable to persist ${key} in localStorage.`, error);
    return fallbackCurrent;
  }
  if (fallbackCurrent) {
    try {
      window.sessionStorage.removeItem(fallbackKey);
    } catch (error) {
      console.warn(`Unable to clear the current session fallback for ${key}.`, error);
    }
  }
  return true;
}
function readSessionValue(key) {
  try {
    return window.sessionStorage.getItem(key);
  } catch (error) {
    console.warn(`Unable to read ${key} from sessionStorage.`, error);
    return null;
  }
}
function writeSessionValue(key, value) {
  try {
    window.sessionStorage.setItem(key, value);
  } catch (error) {
    console.warn(`Unable to persist ${key} in sessionStorage.`, error);
  }
}
function loadBag() {
  const stored = readPersistentValue(BAG_STORAGE_KEY);
  if (!stored) return [];
  try {
    const items = JSON.parse(stored);
    if (!Array.isArray(items)) throw new TypeError("The saved bag is not an array.");
    return items.filter(item =>
      item && typeof item.id === "string" && typeof item.name === "string" &&
      typeof item.pack === "string" && Number.isFinite(Number(item.price)) &&
      Number(item.price) >= 0 && Number.isSafeInteger(item.qty) && item.qty > 0
    ).map(item => ({
      ...item,
      key: typeof item.key === "string" ? item.key : `${item.id}-${item.pack}`,
      indian: typeof item.indian === "string" ? item.indian : "",
      image: typeof item.image === "string" ? item.image : ""
    }));
  } catch (error) {
    console.warn("The saved enquiry bag is invalid and was ignored.", error);
    return [];
  }
}
function moneyToCents(amount) {
  const value = Number(amount);
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : 0;
}
function bagSubtotalCents(items = BAG) {
  return items.reduce((sum, item) => {
    const quantity = Number.isSafeInteger(item.qty) && item.qty > 0 ? item.qty : 0;
    return sum + moneyToCents(item.price) * quantity;
  }, 0);
}
function calculatePromotionTotals(subtotalCents) {
  const subtotal = Number.isFinite(subtotalCents) ? Math.max(0, Math.round(subtotalCents)) : 0;
  const discount = rewardUnlocked ? Math.round(subtotal * 5 / 100) : 0;
  const freeDelivery = subtotal >= FREE_DELIVERY_THRESHOLD_CENTS;
  return {
    subtotalCents: subtotal,
    discountCents: discount,
    discountedSubtotalCents: Math.max(0, subtotal - discount),
    freeDelivery,
    remainingCents: Math.max(0, FREE_DELIVERY_THRESHOLD_CENTS - subtotal),
    progressPercent: Math.min(100, subtotal / FREE_DELIVERY_THRESHOLD_CENTS * 100),
    estimatedTotalCents: Math.max(0, subtotal - discount),
    savingsCents: discount
  };
}
function formatMoney(cents) {
  return "₹" + (Math.max(0, Number(cents) || 0) / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}
function formatOrderSummary(items) {
  const subtotalCents = bagSubtotalCents(items);
  const totals = calculatePromotionTotals(subtotalCents);
  const lines = items.map(item => {
    const unitPriceCents = moneyToCents(item.price);
    return `${item.name} (${item.indian}) - ${item.pack} × ${item.qty} @ ${formatMoney(unitPriceCents)} each = ${formatMoney(unitPriceCents * item.qty)}`;
  });
  const delivery = totals.freeDelivery
    ? "Complimentary (merchandise subtotal meets the ₹2,000 threshold)"
    : "Charges to be confirmed during order confirmation";
  const estimatedTotal = totals.freeDelivery
    ? `Estimated total: ${formatMoney(totals.estimatedTotalCents)}`
    : `Estimated total before delivery charges: ${formatMoney(totals.estimatedTotalCents)}`;
  return [
    "Hello Organic Heaven,",
    "",
    "I would like to enquire about:",
    ...lines,
    "",
    `Merchandise subtotal: ${formatMoney(totals.subtotalCents)}`,
    `Exclusive 5% reward: ${rewardUnlocked ? "Applied" : "Not unlocked"}`,
    `Discount amount: -${formatMoney(totals.discountCents)}`,
    `Delivery: ${delivery}`,
    estimatedTotal,
    `Total confirmed savings (discount only): ${formatMoney(totals.savingsCents)}`
  ].join("\n");
}
function buildOrderMailto(items, subject = "Order Enquiry - Organic Heaven") {
  return `mailto:brandorganicheaven@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(formatOrderSummary(items))}`;
}

function productImage(product) {
  return BASE_PATH + "assets/images/" + product.image;
}
function categoryImage(category) {
  return BASE_PATH + "assets/images/categories/" + category + ".jpg";
}
function cardImageFallback(event) {
  const box = event.target.closest(".product-image") || event.target.parentElement;
  event.target.remove();
  box.innerHTML = '<div style="height:100%;display:grid;place-items:center;text-align:center;padding:16px;background:#E9DDCC;color:#73543F"><div><strong>' + (box.dataset.name || "Organic Heaven") + '</strong><br><small>' + (box.dataset.category || "") + '</small></div></div>';
}
function getBagCount() { return BAG.reduce((sum,item)=>sum+(Number.isSafeInteger(item.qty)?item.qty:0),0); }
function saveBag(){
  const persisted=writePersistentValue(BAG_STORAGE_KEY,JSON.stringify(BAG));
  const warning=document.querySelector(".drawer-storage-warning");
  if(warning)warning.hidden=persisted;
  updateBagCount();renderDrawer();
}
function updateBagCount(){document.querySelectorAll(".bag-count").forEach(el=>el.textContent=getBagCount());}
function addToBag(product, packIndex=0, qty=1){
  if(!product||!Array.isArray(product.packs)||!product.packs[packIndex])return;
  const pack=product.packs[packIndex];
  const quantity=Number.isSafeInteger(qty)&&qty>0?qty:1;
  const key=product.id+"-"+pack[0];
  const found=BAG.find(item=>item.key===key);
  if(found){found.qty+=quantity}else{BAG.push({key,id:product.id,name:product.name,indian:product.indian,pack:pack[0],price:pack[1],qty:quantity,image:product.image,category:product.category});}
  saveBag();openDrawer();
}
function bagSubtotal(){return bagSubtotalCents()/100;}
function renderDrawer(){
  const list=document.querySelector(".bag-items"); if(!list)return;
  list.innerHTML=BAG.length?BAG.map((item,index)=>`
    <div class="bag-item">
      <img src="${BASE_PATH+'assets/images/'+item.image}" data-name="${item.name}" onerror="this.style.display='none'">
      <div><strong>${item.name}</strong><br><small>${item.indian} · ${item.pack}</small><br><span>${formatMoney(moneyToCents(item.price))}</span></div>
      <div><div class="qty"><button onclick="changeQty(${index},-1)">−</button><span>${item.qty}</span><button onclick="changeQty(${index},1)">+</button></div><button class="btn btn-link btn-sm" onclick="removeBag(${index})">Remove</button></div>
    </div>`).join("")
    :'<p>Your enquiry bag is empty.</p>';
  const totals=calculatePromotionTotals(bagSubtotalCents());
  document.querySelector(".subtotal-value").textContent=formatMoney(totals.subtotalCents);
  document.querySelector(".discount-value").textContent="-"+formatMoney(totals.discountCents);
  document.querySelector(".discount-line").hidden=!rewardUnlocked||!BAG.length;
  document.querySelector(".delivery-value").textContent=totals.freeDelivery?"Complimentary":"To be confirmed";
  document.querySelector(".drawer-total strong").textContent=formatMoney(totals.estimatedTotalCents);
  document.querySelector(".delivery-note").hidden=totals.freeDelivery||!BAG.length;
  document.querySelector(".savings-value").textContent=formatMoney(totals.savingsCents);
  const savingsMessage=document.querySelector(".savings-message");
  savingsMessage.textContent=rewardUnlocked
    ?`You've saved ${formatMoney(totals.savingsCents)}${totals.freeDelivery?" and unlocked complimentary delivery.":" with your exclusive 5% reward."}`
    :totals.freeDelivery?"You've unlocked complimentary delivery.":"";
  savingsMessage.hidden=!BAG.length||(!rewardUnlocked&&!totals.freeDelivery);
  const progress=document.querySelector(".delivery-progress-track");
  const progressFill=document.querySelector(".delivery-progress-fill");
  progressFill.style.width=totals.progressPercent+"%";
  progress.setAttribute("aria-valuenow",String(totals.progressPercent));
  document.querySelector(".delivery-progress").classList.toggle("is-unlocked",totals.freeDelivery);
  document.querySelector(".delivery-progress-message").textContent=totals.freeDelivery
    ?"You've unlocked complimentary delivery!"
    :BAG.length
      ?`You're just ${formatMoney(totals.remainingCents)} away from complimentary delivery!`
      :"Add products to start your complimentary delivery progress.";
  document.querySelector(".estimated-total-label").textContent=totals.freeDelivery
    ?"Estimated total"
    :"Estimated total before delivery charges";
}
function changeQty(index,delta){if(!BAG[index]||!Number.isSafeInteger(delta))return;BAG[index].qty+=delta;if(BAG[index].qty<1)BAG.splice(index,1);saveBag();}
function removeBag(index){BAG.splice(index,1);saveBag();}
function openDrawer(){document.querySelector(".drawer").classList.add("open");document.querySelector(".drawer-backdrop").classList.add("open");renderDrawer();}
function closeDrawer(){document.querySelector(".drawer").classList.remove("open");document.querySelector(".drawer-backdrop").classList.remove("open");}
function openModal(){
  const modal=document.querySelector(".enquiry-modal");
  if(!modal)return;
  if(!modal.classList.contains("open")){
    modalReturnFocus=document.activeElement;
    modalPreviousOverflow=document.body.style.overflow;
    document.body.style.overflow="hidden";
  }
  modal.classList.add("open");
  document.querySelector(".modal-backdrop").classList.add("open");
  modal.querySelector(".modal-close").focus();
}
function openRewardModal(){
  if(rewardPopupShown)return;
  rewardPopupShown=true;
  writePersistentValue(REWARD_POPUP_STORAGE_KEY,"1");
  if(document.querySelector(".drawer.open"))closeDrawer();
  document.querySelector(".enquiry-modal-content").hidden=true;
  document.querySelector(".reward-modal-content").hidden=false;
  document.querySelector(".enquiry-modal").setAttribute("aria-label","5% reward unlocked");
  document.querySelector(".enquiry-modal").classList.add("reward-active");
  openModal();
}
function closeModal(){
  const modal=document.querySelector(".enquiry-modal");
  const wasOpen=modal&&modal.classList.contains("open");
  if(modal){
    modal.classList.remove("open","reward-active");
    modal.setAttribute("aria-label","Enquiry");
    document.querySelector(".enquiry-modal-content").hidden=false;
    document.querySelector(".reward-modal-content").hidden=true;
  }
  document.querySelector(".modal-backdrop").classList.remove("open");
  if(wasOpen){
    document.body.style.overflow=modalPreviousOverflow;
    if(modalReturnFocus&&modalReturnFocus.isConnected)modalReturnFocus.focus();
    modalReturnFocus=null;
  }
  writeSessionValue("ohModalSeen","1");
}
function unlockReward(){
  if(rewardUnlocked)return;
  rewardUnlocked=true;
  const persisted=writePersistentValue(REWARD_STORAGE_KEY,"1");
  document.querySelector(".reward-storage-warning").hidden=persisted;
  renderDrawer();
  openRewardModal();
}
function initHomepageRewardUnlock(){
  if(!document.querySelector("#houseFavourites")||rewardUnlocked)return;
  let checkTimer;
  const checkAtBottom=()=>{
    const documentHeight=document.documentElement.scrollHeight;
    if(window.scrollY+window.innerHeight<documentHeight-2)return;
    window.clearTimeout(checkTimer);
    checkTimer=window.setTimeout(()=>{
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        const currentHeight=document.documentElement.scrollHeight;
        if(currentHeight===documentHeight&&window.scrollY+window.innerHeight>=currentHeight-2){
          window.removeEventListener("scroll",checkAtBottom);
          unlockReward();
        }
      }));
    },250);
  };
  window.addEventListener("scroll",checkAtBottom,{passive:true});
}
function handleOverlayKeydown(event){
  if(event.key==="Escape"){closeModal();closeDrawer();return;}
  const modal=document.querySelector(".enquiry-modal.open");
  if(event.key!=="Tab"||!modal)return;
  const focusable=[...modal.querySelectorAll('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])')]
    .filter(element=>!element.hidden&&element.offsetParent!==null);
  if(!focusable.length){event.preventDefault();modal.focus();return;}
  const first=focusable[0],last=focusable[focusable.length-1];
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
}
function submitHeaderSearch(event){
  event.preventDefault();
  const q=document.querySelector(".search-bar input").value.trim();
  const cat=document.querySelector(".search-bar select").value;
  window.location.href=BASE_PATH+"html/shop.html?q="+encodeURIComponent(q)+"&cat="+encodeURIComponent(cat);
}

function shellHeader(){
  const header=`
  <div class="announcement"><div class="announcement-track"><span>Fresh Harvest Sale is Live &nbsp; • &nbsp; Complimentary Delivery on Orders of ₹2,000 &amp; Above &nbsp; • &nbsp; Enquire Now &amp; Order Direct on Instagram or Gmail &nbsp; • &nbsp; Kashmir-Inspired Pantry Essentials &nbsp; • &nbsp; Zero Bare-Hand Contact &nbsp; • &nbsp; Where Luxury Meets Affordability &nbsp; • &nbsp;</span><span>Fresh Harvest Sale is Live &nbsp; • &nbsp; Complimentary Delivery on Orders of ₹2,000 &amp; Above &nbsp; • &nbsp; Enquire Now &amp; Order Direct on Instagram or Gmail &nbsp; • &nbsp; Kashmir-Inspired Pantry Essentials &nbsp; • &nbsp; Zero Bare-Hand Contact &nbsp; • &nbsp; Where Luxury Meets Affordability &nbsp; • &nbsp;</span></div><button class="announce-action js-modal">Enquire Now</button></div>
  <header class="utility"><div class="container utility-inner">
    <a class="brand" href="${BASE_PATH}index.html"><img class="brand-logo" src="${BASE_PATH}assets/logo.jpg" onerror="this.src='${BASE_PATH}assets/images/logo.jpg'"><div><div class="brand-name">ORGANIC HEAVEN</div><div class="brand-tag">PURE. EARTHY. WHOLESOME.</div></div></a>
    <form class="search-bar" onsubmit="submitHeaderSearch(event)"><input aria-label="Search" placeholder="Search almonds, Kashmiri chilli, cardamom, kahwa..."><select aria-label="Category"><option value="all">All Categories</option><option value="premium-nuts">Premium Nuts</option><option value="dried-fruits">Dried Fruits</option><option value="edible-seeds">Edible Seeds</option><option value="whole-spices">Whole Spices</option><option value="ground-spices">Ground Spices</option><option value="tea-collection">Tea Collection</option></select><button aria-label="Search"><i class="bi bi-search"></i></button></form>
    <div class="utility-actions"><button class="outline-btn js-modal">Enquire / Order</button><button class="bag-btn" onclick="openDrawer()"><span class="bag-count">0</span><i class="bi bi-bag"></i><span>Bag</span></button><button class="menu-toggle" onclick="toggleMobileNav()">☰</button></div>
  </div></header>
  <nav class="category-nav"><div class="container category-nav-inner">
    <a class="nav-link" href="${BASE_PATH}index.html">Home</a><a class="nav-link" href="${BASE_PATH}html/shop.html">All Products</a>
    ${Object.entries(CATEGORY_LABELS).map(([slug,label])=>`<div class="nav-link dropdown"><a href="${BASE_PATH}html/${slug}.html">${label} ▾</a><div class="dropdown-menu">${PRODUCTS.filter(p=>p.category===slug).slice(0,4).map(p=>`<a href="${BASE_PATH}html/product.html?id=${p.id}">${p.name}</a>`).join("")}</div></div>`).join("")}
    <a class="nav-link" href="${BASE_PATH}html/journey.html">Our Journey</a><a class="nav-link" href="${BASE_PATH}html/about.html">About Us</a><a class="nav-link" href="${BASE_PATH}html/contact.html">Contact</a>
  </div><div class="mobile-nav"><a href="${BASE_PATH}index.html">Home</a><a href="${BASE_PATH}html/shop.html">All Products</a>${Object.entries(CATEGORY_LABELS).map(([slug,label])=>`<a href="${BASE_PATH}html/${slug}.html">${label}</a>`).join("")}<a href="${BASE_PATH}html/journey.html">Our Journey</a><a href="${BASE_PATH}html/about.html">About Us</a><a href="${BASE_PATH}html/contact.html">Contact</a></div></nav>`;
  document.querySelectorAll("[data-site-header]").forEach(el=>el.innerHTML=header);
}
function toggleMobileNav(){document.querySelector(".mobile-nav").classList.toggle("open");}
function shellFooter(){
  const footer=`<div class="footer-wrap"><footer class="footer container">
    <div class="footer-brand"><img src="${BASE_PATH}assets/logo.jpg" onerror="this.src='${BASE_PATH}assets/images/logo.jpg'"><h3>Organic Heaven</h3><p>Where luxury meets affordability. Pantry essentials rooted in Ramban, Jammu & Kashmir.</p><p>FSSAI 21026333000209</p></div>
    <div><h3>Shop Collections</h3><a href="${BASE_PATH}html/shop.html">All Products</a>${Object.entries(CATEGORY_LABELS).map(([slug,label])=>`<a href="${BASE_PATH}html/${slug}.html">${label}</a>`).join("")}</div>
    <div><h3>Explore</h3><a href="${BASE_PATH}html/journey.html">Our Journey</a><a href="${BASE_PATH}html/about.html">About Us</a><a href="${BASE_PATH}html/contact.html">Contact</a><a href="#" class="js-modal">Enquire Now</a></div>
    <div><h3>Direct Connect</h3><a href="https://instagram.com/organic_heaven.co" target="_blank" rel="noopener"><i class="bi bi-instagram"></i> Instagram</a><a href="mailto:brandorganicheaven@gmail.com"><i class="bi bi-envelope"></i> Gmail</a><p>News from our harvest shelf</p><form class="newsletter" onsubmit="newsletterThanks(event)"><input required type="email" aria-label="Email address" placeholder="Email address"><button>Join</button></form></div>
  </footer></div>`;
  document.querySelectorAll("[data-site-footer]").forEach(el=>el.innerHTML=footer);
}
function shellOverlays(){
  const overlays=`
    <div class="modal-backdrop" onclick="closeModal()"></div>
    <section class="enquiry-modal" role="dialog" aria-modal="true" aria-label="Enquiry" tabindex="-1">
      <button class="modal-close" onclick="closeModal()" aria-label="Close">×</button>
      <div class="enquiry-modal-content">
        <img class="modal-logo" src="${BASE_PATH}assets/logo.jpg" onerror="this.src='${BASE_PATH}assets/images/logo.jpg'">
        <h2>Enquire Now — Order Fresh From Organic Heaven</h2>
        <p>Ready to place an order, check seasonal harvest availability, or plan a festive pantry hamper? Connect with us directly on Instagram or Gmail.</p>
        <div class="modal-actions">
          <a class="primary text-center" href="https://instagram.com/organic_heaven.co" target="_blank" rel="noopener"><i class="bi bi-instagram"></i> Order / Enquire on Instagram</a>
          <a class="secondary text-center" href="mailto:brandorganicheaven@gmail.com?subject=Order%20%26%20Product%20Enquiry%20-%20Organic%20Heaven"><i class="bi bi-envelope"></i> Order / Enquire via Gmail</a>
        </div>
      </div>
      <div class="reward-modal-content" hidden>
        <div class="kicker">A Little Gift From Us</div>
        <h2>You've unlocked 5% OFF!</h2>
        <p>Thank you for exploring Organic Heaven. Your exclusive reward has been automatically added to your bag.</p>
        <p class="storage-warning reward-storage-warning" role="status" hidden>Your 5% reward is active for this visit, but browser storage could not save it. It may not be available after closing this page.</p>
        <button class="primary reward-continue" onclick="closeModal()">Continue Shopping</button>
      </div>
    </section>
    <div class="drawer-backdrop" onclick="closeDrawer()"></div>
    <aside class="drawer">
      <div class="drawer-head"><h2>Enquiry Bag</h2><button class="modal-close" onclick="closeDrawer()">×</button></div>
      <div class="bag-items"></div>
      <p class="storage-warning drawer-storage-warning" role="status" hidden>Your bag could not be saved to browser storage. It may be lost when this page closes.</p>
      <section class="delivery-progress" aria-label="Complimentary delivery progress">
        <p class="delivery-progress-message" aria-live="polite"></p>
        <div class="delivery-progress-track" role="progressbar" aria-label="Progress toward complimentary delivery" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
          <div class="delivery-progress-fill"></div>
        </div>
      </section>
      <div class="bag-summary" aria-live="polite">
        <div class="bag-summary-line"><span>Merchandise subtotal</span><strong class="subtotal-value">₹0.00</strong></div>
        <div class="bag-summary-line discount-line" hidden><span>Exclusive 5% reward</span><strong class="discount-value">-₹0.00</strong></div>
        <div class="bag-summary-line"><span>Delivery</span><strong class="delivery-value">To be confirmed</strong></div>
        <p class="delivery-note">Delivery charges will be confirmed during order confirmation.</p>
        <div class="bag-summary-line savings-line"><span>Total confirmed savings</span><strong class="savings-value">₹0.00</strong></div>
        <p class="savings-message" hidden></p>
      </div>
      <div class="drawer-total"><span class="estimated-total-label">Estimated total before delivery charges</span><strong>₹0.00</strong></div>
      <div class="drawer-actions">
        <button class="primary" onclick="sendGmailOrder()">Send Order via Gmail</button>
        <a class="secondary text-center" href="https://instagram.com/organic_heaven.co" target="_blank" rel="noopener">Message on Instagram</a>
      </div>
    </aside>`;
  document.body.insertAdjacentHTML("beforeend",overlays);
}
function newsletterThanks(event){event.preventDefault();const form=event.target;form.innerHTML="<span>Thank you. Your email has been noted.</span>";}
function sendGmailOrder(){
  if(!BAG.length){openModal();return;}
  window.location.href=buildOrderMailto(BAG);
}
function handlePersistentStorageChange(event){
  const keys=[BAG_STORAGE_KEY,REWARD_STORAGE_KEY,REWARD_POPUP_STORAGE_KEY];
  const changedKeys=event.key===null?keys:keys.filter(key=>key===event.key);
  for(const key of changedKeys){
    let latestValue=event.key===null?null:event.newValue;
    try {
      latestValue=window.localStorage.getItem(key);
    } catch (error) {
      console.warn(`Unable to read the latest value of ${key} after a storage change.`,error);
    }
    const fallbackKey=SESSION_FALLBACK_PREFIX+key;
    try {
      window.sessionStorage.setItem(fallbackKey,latestValue===null?"":latestValue);
    } catch (error) {
      console.warn(`Unable to sync the session fallback for ${key} after a storage change.`,error);
      try {
        window.sessionStorage.removeItem(fallbackKey);
      } catch (clearError) {
        console.warn(`Unable to clear the stale session fallback for ${key}.`,clearError);
      }
    }
    if(key===BAG_STORAGE_KEY){
      BAG=loadBag();
      updateBagCount();
      renderDrawer();
    } else if(key===REWARD_STORAGE_KEY){
      rewardUnlocked=latestValue==="1";
      renderDrawer();
    } else {
      rewardPopupShown=latestValue==="1";
    }
  }
}
function renderProductCard(p,showButton=true){
  return `<article class="product-card"><a href="${BASE_PATH}html/product.html?id=${p.id}"><div class="product-image" data-name="${p.name}" data-category="${CATEGORY_LABELS[p.category]}"><img src="${productImage(p)}" alt="${p.name}" loading="lazy" onerror="cardImageFallback(event)"></div></a><span class="cat">${CATEGORY_LABELS[p.category]}</span><a href="${BASE_PATH}html/product.html?id=${p.id}"><h3>${p.name}</h3><div class="indian-name">${p.indian}</div></a><div class="price">From ₹${p.packs[0][1].toLocaleString("en-IN")}</div><div class="stars">★ ★ ★ ★ ★</div><div class="stock">● In stock</div>${showButton?`<button class="primary add-bag" onclick='addToBag(PRODUCTS.find(x=>x.id=="${p.id}"))'>Add to Bag</button>`:""}</article>`;
}
function initCatalog(){
  const panel=document.querySelector("[data-catalog]");
  if(!panel)return;
  const category=panel.dataset.category;
  const params=new URLSearchParams(window.location.search);
  const q=params.get("q")||"";
  const cat=params.get("cat")&&params.get("cat")!=="all"?params.get("cat"):category;
  let filtered=PRODUCTS.filter(p=>!category||p.category===category);
  if(!category&&cat&&cat!=="all"){filtered=filtered.filter(p=>p.category===cat);}
  if(q){const term=q.toLowerCase();filtered=filtered.filter(p=>(p.name+" "+p.indian+" "+p.grade+" "+p.category).toLowerCase().includes(term));}
  panel.querySelector(".catalog-grid").dataset.fullcount=filtered.length;
  function applyFilters(){
    let result=filtered.slice();
    const checked=[...document.querySelectorAll(".filter-subtype:checked")].map(el=>el.value);
    if(checked.length){result=result.filter(p=>checked.includes(p.category));}
    const price=[...document.querySelectorAll(".filter-price:checked")].map(el=>el.value);
    if(price.length){result=result.filter(p=>price.some(v=>v==="under"?(p.packs[0][1]<200):v==="mid"?(p.packs[0][1]>=200&&p.packs[0][1]<=500):v==="high"?(p.packs[0][1]>500&&p.packs[0][1]<=1000):p.packs[0][1]>1000));}
    const sort=panel.querySelector("#sortSelect")?.value;
    if(sort==="low")result.sort((a,b)=>a.packs[0][1]-b.packs[0][1]);
    if(sort==="high")result.sort((a,b)=>b.packs[0][1]-a.packs[0][1]);
    if(sort==="name")result.sort((a,b)=>a.name.localeCompare(b.name));
    render(result);
  }
  function render(result){
    const grid=panel.querySelector(".catalog-grid");
    panel.querySelector(".item-count").textContent="Showing 1 - "+result.length+" of "+result.length+" products";
    grid.innerHTML=result.length?result.map(p=>renderProductCard(p)).join(""):`<div class="empty-state" style="grid-column:1/-1"><h3>No products match your filter</h3><button class="primary" onclick="clearCatalogFilters()">Clear Filters</button></div>`;
  }
  window.clearCatalogFilters=()=>{document.querySelectorAll(".filters input").forEach(el=>el.checked=false);applyFilters();};
  document.querySelectorAll(".filters input").forEach(el=>el.addEventListener("change",applyFilters));
  panel.querySelector("#sortSelect")?.addEventListener("change",applyFilters);
  panel.querySelectorAll(".view-toggle").forEach(btn=>btn.addEventListener("click",()=>{panel.querySelector(".catalog-grid").classList.toggle("list-view",btn.dataset.view==="list");}));
  applyFilters();
}
function initProductDetail(){
  const mount=document.querySelector("[data-product-detail]");
  if(!mount)return;
  const id=new URLSearchParams(window.location.search).get("id");
  const product=PRODUCTS.find(p=>p.id===id)||PRODUCTS[0];
  let packIndex=0,qty=1;
  mount.innerHTML=`<nav class="breadcrumb">Home &gt; ${CATEGORY_LABELS[product.category]} &gt; ${product.name}</nav><div class="product-detail"><div class="detail-image"><img src="${productImage(product)}" alt="${product.name}" onerror="cardImageFallback(event)"></div><div class="detail-info"><span class="kicker">${CATEGORY_LABELS[product.category]}</span><h1>${product.name}</h1><div class="indian-name" style="font-size:16px">${product.indian}</div><div class="grade-badge">${product.grade}</div><h2 id="detailPrice">₹${product.packs[0][1].toLocaleString("en-IN")}</h2><div class="pack-pills">${product.packs.map((pack,i)=>`<button class="${i===0?"active":""}" onclick="selectPack(${i})">${pack[0]}</button>`).join("")}</div><div class="qty-wrap"><button onclick="detailQty(-1)">−</button><strong id="detailQty">1</strong><button onclick="detailQty(1)">+</button></div><div class="detail-actions" style="margin-top:16px"><button class="primary" onclick="detailAdd()">Add to Enquiry Bag</button><a class="secondary text-center" id="instaProduct" href="https://instagram.com/organic_heaven.co" target="_blank" rel="noopener">Enquire on Instagram</a><a class="secondary text-center" id="gmailProduct" href="#">Order via Gmail</a></div><div class="details-accordion"><details open><summary>Origin & Grade</summary><p>${product.grade}. Sourced through our direct-origin grower network and checked lot by lot for grade, aroma and moisture.</p></details><details><summary>Hygiene Standard</summary><p>Zero bare-hand contact: trained personnel use sanitised food-grade gloves, hairnets, masks and clean aprons.</p></details><details><summary>Storage & Allergen Details</summary><p>Store in a cool, dry place in the sealed pouch or jar. Check the selected SKU pack label for allergen declarations.</p></details><details><summary>FSSAI Registration</summary><p>Food Business Registration 21026333000209. Ramban, Jammu & Kashmir.</p></details></div></div></div>`;
  window.selectPack=(i)=>{packIndex=i;document.querySelectorAll(".pack-pills button").forEach((b,x)=>b.classList.toggle("active",x===i));document.querySelector("#detailPrice").textContent="₹"+product.packs[i][1].toLocaleString("en-IN");updateProductLinks();};
  window.detailQty=(d)=>{qty=Math.max(1,qty+d);document.querySelector("#detailQty").textContent=qty;updateProductLinks();};
  window.detailAdd=()=>addToBag(product,packIndex,qty);
  function updateProductLinks(){
    const pack=product.packs[packIndex];
    const item={name:product.name,indian:product.indian,pack:pack[0],price:pack[1],qty};
    document.querySelector("#gmailProduct").href=buildOrderMailto([item],"Product Enquiry - "+product.name);
  }
  updateProductLinks();
  const related=PRODUCTS.filter(p=>p.category===product.category&&p.id!==product.id).slice(0,4);
  mount.insertAdjacentHTML("beforeend",`<section class="section"><h2 class="section-title">From the Same Collection</h2><div class="related-grid">${related.map(p=>renderProductCard(p,false)).join("")}</div></section>`);
}
document.addEventListener("DOMContentLoaded",()=>{
  shellHeader();shellFooter();shellOverlays();updateBagCount();renderDrawer();
  window.addEventListener("storage",handlePersistentStorageChange);
  document.querySelectorAll(".js-modal").forEach(el=>el.addEventListener("click",e=>{e.preventDefault();openModal();}));
  document.addEventListener("keydown",handleOverlayKeydown);
  if(!readSessionValue("ohModalSeen"))setTimeout(openModal,850);
  initHomepageRewardUnlock();
  initCatalog();initProductDetail();
});
