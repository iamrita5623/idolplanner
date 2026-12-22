try {
const { createApp, ref, computed, onMounted, watch, nextTick } = Vue;
        createApp({
            setup() {

                // 追蹤當前登入使用者狀態
const currentUser = ref(null);

// Browser Magic Link and standalone PKCE handoff; SDK retains the verifier locally.
const appLoginMode=!!(window.navigator?.standalone||window.matchMedia?.('(display-mode: standalone)').matches);
const pendingLoginKey='idolplanner-pkce-pending-v1';
const readPendingLogin=()=>{try{const p=JSON.parse(localStorage.getItem(pendingLoginKey)||'null');return p&&typeof p.email==='string'&&Number.isFinite(p.at)&&Date.now()-p.at>=0&&Date.now()-p.at<3600000?p:null;}catch(e){return null;}};
const pendingLogin=appLoginMode?readPendingLogin():null;
const loginEmail=ref(pendingLogin?.email||''),loginCode=ref(''),loginSentEmail=ref(pendingLogin?.email||''),loginBusy=ref(false),loginMessage=ref('');
const relayEndpoint='https://glnucmilbncytgvrrjqo.supabase.co/functions/v1/idolplanner-auth-relay';
const relayHex=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const relayHash=async(s)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const relayCall=async(body)=>{const r=await fetch(relayEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('Relay unavailable');return r.json();};
const relayPairCode=ref(pendingLogin?.relayId?.slice(0,8).toUpperCase()||'');
let relayPollBusy=false,relayPollAfter=0,relayStoppedId='';
const pollLoginRelay=async(force=false)=>{
 if(!appLoginMode||document.visibilityState==='hidden'||loginBusy.value||relayPollBusy||isInitializing.value||currentUser.value||storageStatus.value==='error'||backupBusy.value||migrationState.value==='running'||(!force&&Date.now()<relayPollAfter))return;
 const p=readPendingLogin();
 if(!p||!p.relayId||!p.relaySecret||p.relayId===relayStoppedId||p.email!==loginEmail.value.trim()||p.email!==loginSentEmail.value||Date.now()-p.at>=900000)return;
 relayPollBusy=true;relayPollAfter=Date.now()+3000;
 try{
  const r=await relayCall({action:'claim',id:p.relayId,secret:p.relaySecret});
  const now=readPendingLogin();
  if(!now||now.relayId!==p.relayId||loginBusy.value||currentUser.value)return;
  if(r.status==='claimed'&&typeof r.code==='string'){relayStoppedId=p.relayId;loginCode.value=r.code;await verifyLoginCode();}
  else if(r.status==='unavailable'){relayStoppedId=p.relayId;loginMessage.value='自動授權未完成，可複製網頁授權碼貼上，或重新發送登入連結。';}
 }catch(e){relayPollAfter=Date.now()+3000;loginMessage.value='正在重新確認裝置授權；若尚未登入，可點擊檢查授權狀態。';}finally{relayPollBusy=false;}
};
const resumeLoginRelay=()=>{
 if(document.visibilityState==='hidden'||!readPendingLogin()?.relayId)return;
 relayPollAfter=0;
 void pollLoginRelay(true);
 for(const delay of [700,1800,4000])setTimeout(()=>{void pollLoginRelay(true);},delay);
};
onMounted(()=>{if(!appLoginMode)return;window.addEventListener('focus',resumeLoginRelay);window.addEventListener('pageshow',resumeLoginRelay);document.addEventListener('visibilitychange',resumeLoginRelay);window.addEventListener('online',resumeLoginRelay);setInterval(()=>{void pollLoginRelay();},3000);setTimeout(resumeLoginRelay,1000);});
const loginWithEmail=async(manual=false)=>{
 const email=loginEmail.value.trim();
 if(loginBusy.value||isInitializing.value||currentUser.value)return;
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){loginMessage.value='請輸入有效的 Email 地址';return;}
 if(storageStatus.value==='error'||backupBusy.value||migrationState.value==='running'){loginMessage.value='請先完成本機備份或儲存，再登入。';return;}
 loginBusy.value=true;loginMessage.value='';
 try{
  let emailRedirectTo=appLoginMode?new URL('auth-handoff.html',window.location.href).href.split('?')[0].split('#')[0]:window.location.origin+window.location.pathname;
  if(appLoginMode){
   const pending={email,at:Date.now()};relayPairCode.value='';loginSentEmail.value='';
   if(!manual){try{const id=relayHex(),secret=relayHex(),readHash=await relayHash(secret);const r=await relayCall({action:'start',id,readHash});if(r.status!=='ready')throw Error('Relay unavailable');pending.relayId=id;pending.relaySecret=secret;relayPairCode.value=id.slice(0,8).toUpperCase();emailRedirectTo+='?relay='+id;}catch(e){/* keep fixed redirect and manual handoff */}}
   localStorage.setItem(pendingLoginKey,JSON.stringify(pending));
  }
  const {error}=await supabase.auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo}});if(error)throw error;
  loginSentEmail.value=email;loginCode.value='';loginMessage.value=appLoginMode?(relayPairCode.value?'請點擊信件登入連結，確認網頁配對碼與 App 相同後授權，再返回 App。':'請點擊信件登入連結，複製網頁顯示的授權碼，再回到 App 貼上。'):'登入連結已發送，請在此瀏覽器開啟信件連結。';
 }catch(e){if(appLoginMode){try{localStorage.removeItem(pendingLoginKey);}catch(_){}loginSentEmail.value='';relayPairCode.value='';}loginMessage.value='無法發送登入連結，請確認 Email 或稍後再試。';}finally{loginBusy.value=false;}
};
const verifyLoginCode=async()=>{
 if(!appLoginMode||loginBusy.value||isInitializing.value||currentUser.value)return;
 const pending=readPendingLogin(),code=loginCode.value.trim();
 if(!pending||pending.email!==loginEmail.value.trim()||pending.email!==loginSentEmail.value){loginMessage.value='登入要求已過期或 Email 已變更，請重新發送登入連結。';return;}
 if(!/^[A-Za-z0-9_-]{20,200}$/.test(code)){loginMessage.value='請貼上驗證網頁顯示的完整授權碼，不是信件連結。';return;}
 if(storageStatus.value==='error'||backupBusy.value||migrationState.value==='running'){loginMessage.value='請先完成本機備份或儲存，再登入。';return;}
 loginBusy.value=true;loginMessage.value='';
 try{
  const {data,error}=await supabase.auth.exchangeCodeForSession(code);if(error||!data?.session)throw error||Error('Session unavailable');
  if(String(data.user?.email||data.session.user?.email||'').toLowerCase()!==pending.email.toLowerCase()){await supabase.auth.signOut({scope:'local'});throw Error('Account mismatch');}
  localStorage.removeItem(pendingLoginKey);loginCode.value='';loginMessage.value='驗證成功，正在載入帳號資料。';window.location.reload();
 }catch(e){loginCode.value='';loginMessage.value='授權碼無效、已過期或已使用，請重新發送登入連結。';}finally{loginBusy.value=false;}
};

// 2. 登出
const logout = async () => {
    if(storageStatus.value==='error'||backupBusy.value||migrationState.value==='running')return alert('請先完成儲存或備份，再登出');
    if(!confirm('登出前請確認已完成備份。尚未同步的變更可能需要從本機備份還原。確定登出？'))return;
    clearTimeout(cloudSyncTimer);cloudReady.value=false;isInitializing.value=true;
    await cloudWriteQueue.catch(()=>{});
    const {error}=await supabase.auth.signOut();if(error){isInitializing.value=false;loadError.value=true;return alert('登出未完成，請重新載入確認帳號');}
    currentUser.value=null;window.location.reload();
};

// 3. 檢查目前是否已經登入，並自動把雲端資料抓下來或主動備份
/* 舊版讀取邏輯，已停用
const checkUserAndFetchData = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
        currentUser.value = user;
        
        // 從雲端抓取屬於這個使用者的行程資料
        const { data, error } = await supabase
            .from('idol_events')
            .select('*')
            .eq('user_id', user.id);
            
        if (data && data.length > 0 && data[0].event_data) {
            let rawData = data[0].event_data;
            
            // 🌟 自動解開被包多層的物件（例如 {"events": {"events": ...}}），直到找到陣列為止
            let parsedData = rawData;
            while (parsedData && typeof parsedData === 'object' && !Array.isArray(parsedData)) {
                if (parsedData.events) {
                    parsedData = parsedData.events;
                } else if (parsedData.event_data) {
                    parsedData = parsedData.event_data;
                } else {
                    break;
                }
            }
            
            // 如果成功解開成陣列，就放回畫面上
            if (Array.isArray(parsedData)) {
                events.value = parsedData;
                console.log("成功從雲端解析並還原行程資料！", events.value);
            } else {
                console.error("無法解析的雲端資料結構", rawData);
            }
        }
    }
};


*/
let cloudRevision = null;
let cloudBaselineCount = 0;
const checkUserAndFetchData = async () => {
    cloudReady.value = false;
    cloudRevision = null;
    try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError && authError.name!=='AuthSessionMissingError') throw authError;
        if (!user) return { status: 'signed_out' };
        currentUser.value = user;
        const { data, error } = await supabase.from('idol_events')
            .select('event_data,updated_at').eq('user_id', user.id).maybeSingle();
        if (error) throw error;
        if (!data || data.event_data == null) {
            cloudReady.value = false;
            alert('此帳號尚無可確認的雲端備份，已停止自動寫入。請保留原有本機資料。');
            return { status: 'error' };
        }
        const raw = data.event_data;
        const cloudSnapshot = typeof raw === 'string' ? JSON.parse(raw) : raw;
        let parsed = cloudSnapshot;
        for (let i = 0; i < 8 && parsed && !Array.isArray(parsed); i++) {
            if (typeof parsed !== 'object') break;
            if (Object.prototype.hasOwnProperty.call(parsed, 'events')) parsed = parsed.events;
            else if (Object.prototype.hasOwnProperty.call(parsed, 'event_data')) parsed = parsed.event_data;
            else break;
        }
        if (!Array.isArray(parsed)||parsed.some(e=>!e||typeof e!=='object'||Array.isArray(e))) throw new Error('雲端 event_data 格式無法辨識');
        if (!data.updated_at) throw new Error('雲端備份缺少版本時間，已禁止覆寫');
        events.value = parsed;
        if (cloudSnapshot && typeof cloudSnapshot === 'object' && !Array.isArray(cloudSnapshot)) {
            const raw = cloudSnapshot;
            if (Array.isArray(raw.fandoms)) fandoms.value = raw.fandoms;
            if (typeof raw.customTitle === 'string') customTitle.value = raw.customTitle;
            if (typeof raw.themeColor === 'string') themeColor.value = raw.themeColor;
            if(raw.yearlyBudgets && typeof raw.yearlyBudgets==='object') yearlyBudgets.value=cleanBudgets(raw.yearlyBudgets); else if(Number(raw.yearlyBudget)>0 && !yearlyBudgets.value[currentBudgetYear.value]) yearlyBudget.value=Number(raw.yearlyBudget);
            if(Array.isArray(raw.expenseCategories)) expenseCategories.value=cleanExpenseCategories(raw.expenseCategories);
            if(raw.expenseRules && typeof raw.expenseRules==='object') expenseRules.value=cleanExpenseRules(raw.expenseRules);
            if(Array.isArray(raw.favoriteVenues)) favoriteVenues.value=cleanFavoriteVenues(raw.favoriteVenues);
            if(Array.isArray(raw.commonChecklist)) commonChecklist.value=cleanChecklistItems(raw.commonChecklist);
            if (raw.activityCategories && typeof raw.activityCategories==='object' && !Array.isArray(raw.activityCategories)) activityCategoryMap.value=raw.activityCategories;
            else { try { const localCategories=JSON.parse(localStorage.getItem('idolActivityCategories')||'{}'); if(localCategories && typeof localCategories==='object' && !Array.isArray(localCategories)) activityCategoryMap.value=localCategories; } catch(e) { console.warn('本機分類設定讀取失敗',e); } }
            if (raw.confirmedSeries && typeof raw.confirmedSeries==='object' && !Array.isArray(raw.confirmedSeries)) confirmedSeries.value=raw.confirmedSeries;
            if (raw.rejectedSeries && typeof raw.rejectedSeries==='object' && !Array.isArray(raw.rejectedSeries)) rejectedSeries.value=raw.rejectedSeries;
        }
        if (!data.updated_at) throw new Error('雲端備份缺少版本時間，已禁止覆寫');
        cloudRevision = data.updated_at;
        cloudBaselineCount = events.value.length;
        cloudReady.value = true;
        return { status: 'loaded' };
    } catch (error) {
        cloudReady.value = false;
        console.error('雲端讀取失敗，停止自動寫入:', error);
        alert('雲端資料讀取失敗，已暫停雲端同步，請勿清除本機資料。');
        return { status: 'error' };
    }
};
// 網頁一開機時先檢查登入狀態
// 初始化由下方唯一的 onMounted 負責，避免重複抓取雲端資料。

                const events = ref([]);
const isInitializing = ref(true);
const cloudReady = ref(false);
const loadError = ref(false); // 🌟 開機防護：剛開機時禁止自動上傳覆蓋
                const selectedMapYear = ref(String(new Date().getFullYear()));
const selectedMapArtist=ref('ALL'),selectedMapCategory=ref('ALL'),mapSummaryExpanded=ref(false),mapMarkerHintVisible=ref(true);
const mapArtists=computed(()=>[...new Set(events.value.flatMap(normalizedArtists))].sort((a,b)=>a.localeCompare(b,'zh-Hant')));
const mapFilteredEvents=computed(()=>events.value.filter(e=>(selectedMapYear.value==='ALL'||String(e.date||'').startsWith(selectedMapYear.value))&&(selectedMapArtist.value==='ALL'||normalizedArtists(e).includes(selectedMapArtist.value))&&(selectedMapCategory.value==='ALL'||categoryFor(e)===selectedMapCategory.value)));
                const dismissMapMarkerHint=()=>{mapMarkerHintVisible.value=false;};
const activeTab = ref('home');
                const viewMode = ref('upcoming');
                const themeColor = ref(localStorage.getItem('idolTheme') || '#27243B'); 
          
 
             const selectedYear = ref(new Date().getFullYear().toString());
                const expandedEventId = ref(null);
                const isYearlyPrivacy = ref(true); 
                const isEventPrivacy = ref(true); 

                const isSearching = ref(false);
                const searchError = ref('');
     
                
                const searchQuery = ref('');
                
                const showModal = ref(false);
                const showSettingsModal = ref(false); 
                
                const showImportModal = ref(false);
const openImportModal = () => { showImportModal.value = true; };
                const diagnoseImport = async () => {
                    try {
                        showImportModal.value = true;
                        await nextTick();
                        const node = document.querySelector('[data-import-dialog="true"]');
                        const visible = node ? getComputedStyle(node) : null;
                        const details = [
                            '匯入按鈕：事件已觸發',
                            'Vue 狀態：' + showImportModal.value,
                            '視窗 DOM：' + (node ? '存在' : '不存在'),
                            'display：' + (visible ? visible.display : '無'),
                            'visibility：' + (visible ? visible.visibility : '無'),
                            '尺寸：' + (node ? Math.round(node.getBoundingClientRect().width) + '×' + Math.round(node.getBoundingClientRect().height) : '無')
                        ].join('\\n');
                        alert('匯入診斷\\n' + details);
                    } catch(e) { alert('匯入診斷錯誤：' + (e && e.message ? e.message : String(e))); }
                };
                const showShareModal = ref(false);
                const shareBusy = ref(false);
                const shareError = ref('');
                const shareImagePreview = ref('');
                const recapQuotes = [
                    '這一年，因為每一次相見而閃閃發亮。',
                    '每一次出發，都成了青春裡珍貴的回憶。',
                    '燈海熄滅以後，回憶依然發光。',
                    '跨越城市，只為與喜歡的你相見。',
                    '今年的每一次心動，都值得收藏。',
                    '下一次見面之前，先把今天珍藏。',
                    '那些一起合唱的夜晚，永遠不會散場。',
                    '用一張張門票，收藏一整年的幸福。'
                ];
                const recapQuote = ref(recapQuotes[0]);
                const rerollRecapQuote = () => {
                    const choices = recapQuotes.filter(q => q !== recapQuote.value);
                    recapQuote.value = choices[Math.floor(Math.random() * choices.length)];
                    shareImagePreview.value = '';
                };
                const openSharePreview = () => { rerollRecapQuote(); shareError.value = ''; showShareModal.value = true; };
                const shareDistanceAvailable = computed(() => events.value.filter(e => (selectedYear.value === 'ALL' || String(e.date || '').startsWith(String(selectedYear.value))) && e.lat != null && e.lng != null).length >= 2);
                const shareDistanceLabel = computed(() => shareDistanceAvailable.value ? String(totalDistance.value) : '—'); 
                const showTicketModal = ref(false);
                const showCalendarModal = ref(false); 
                const showChangelogModal = ref(false); 
                const showFandomModal = ref(false); 
                const calendarEvent = ref(null);     
  
                const ticketEvent = ref({});
                const isEditing = ref(false);
                const isFandomEditing = ref(false); 
                const editFandomIndex = ref(null); 
                const importJson = ref('');
                let map = null;
                let markers = [];

const isStatsPrivacy = ref(true); 
const storageStatus=ref('saved'),storageError=ref('');const retryStorage=()=>{if(isInitializing.value||loadError.value||backupBusy.value)return;try{const values={[currentUser.value?'idolEvents':'idolGuestEvents']:JSON.stringify(events.value),fandomFandoms:JSON.stringify(fandoms.value),appTitle:customTitle.value,idolTheme:themeColor.value,idolYearlyBudgets:JSON.stringify(yearlyBudgets.value),idolYearlyBudget:String(yearlyBudget.value),idolExpenseCategories:JSON.stringify(expenseCategories.value),idolExpenseRules:JSON.stringify(expenseRules.value),idolFavoriteVenues:JSON.stringify(favoriteVenues.value),idolCommonChecklist:JSON.stringify(commonChecklist.value),idolActivityCategories:JSON.stringify(activityCategoryMap.value),idolConfirmedSeries:JSON.stringify(confirmedSeries.value),idolRejectedSeries:JSON.stringify(rejectedSeries.value)};for(const [k,v] of Object.entries(values))localStorage.setItem(k,v);storageStatus.value='saved';storageError.value='';syncToCloud();}catch(e){storageStatus.value='error';storageError.value='本機儲存失敗，請先匯出備份';}};
const formalMigrationKeys=["idolActivityCategories","idolTheme","idolYearlyBudget","idolConfirmedSeries","idolRejectedSeries","appTitle","fandomFandoms","idolEvents","idolUseCategoryStats","idolGuestEvents","idolYearlyBudgets","idolExpenseCategories","idolExpenseUndo","idolExpenseRules","idolRecapHomeCity","idolRecapHomePoint","idolCommonChecklist","idolFavoriteVenues"];
const migrationState=ref('idle'),migrationMessage=ref('');
const stageFormalStorage=async()=>{if(migrationState.value==='running'||isInitializing.value||loadError.value||backupBusy.value||storageStatus.value==='error')return; migrationState.value='running';migrationMessage.value='';let db;try{if(!window.indexedDB)throw Error('瀏覽器不支援 IndexedDB');const snapshot=Object.fromEntries(formalMigrationKeys.map(k=>[k,localStorage.getItem(k)]).filter(([,v])=>v!==null));for(const k of ['idolEvents','idolGuestEvents','fandomFandoms'])if(k in snapshot&&!Array.isArray(JSON.parse(snapshot[k])))throw Error('原有資料格式異常：'+k);db=await new Promise((resolve,reject)=>{const q=window.indexedDB.open('rita-index-storage-staging-v1',1);q.onupgradeneeded=()=>q.result.createObjectStore('state');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error||Error('資料庫無法開啟'));q.onblocked=()=>reject(Error('請關閉其他網頁分頁'));});await new Promise((resolve,reject)=>{const tx=db.transaction('state','readwrite'),store=tx.objectStore('state');store.put({createdAt:new Date().toISOString(),schema:1,values:snapshot},'migration-copy');tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error('寫入失敗'));});const verified=await new Promise((resolve,reject)=>{const tx=db.transaction('state','readonly'),q=tx.objectStore('state').get('migration-copy');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});if(JSON.stringify(verified?.values)!==JSON.stringify(snapshot))throw Error('寫入後比對不一致');if(formalMigrationKeys.some(k=>localStorage.getItem(k)!==(snapshot[k]??null)))throw Error('原有資料在複製期間已變更，請重新執行');migrationState.value='verified';migrationMessage.value='已複製並核對 '+Object.keys(snapshot).length+' 個資料欄位。原資料仍保留，尚未切換儲存方式。';}catch(e){migrationState.value='error';migrationMessage.value='複製未完成：'+(e.message||e)+'。原有資料未被刪除。';}finally{db?.close();}};
const readFormalSetting=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||'null')??fallback;}catch(e){return fallback;}};
const currentBudgetYear=ref(String(new Date().getFullYear()));
const cleanBudgets=raw=>Object.fromEntries(Object.entries(raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{}).filter(([y,v])=>/^\d{4}$/.test(y)&&Number.isFinite(Number(v))&&Number(v)>0).map(([y,v])=>[y,Number(v)]));
const legacyBudget=Number(localStorage.getItem('idolYearlyBudget'));
const yearlyBudgets=ref(cleanBudgets(readFormalSetting('idolYearlyBudgets',legacyBudget>0?{[currentBudgetYear.value]:legacyBudget}:{})));
const budgetEditYear=ref(currentBudgetYear.value);
const setYearBudget=(year,v)=>{const n=Number(v),next={...yearlyBudgets.value};if(Number.isFinite(n)&&n>0)next[year]=n;else delete next[year];yearlyBudgets.value=next;};
const yearlyBudget=computed({get:()=>yearlyBudgets.value[currentBudgetYear.value]||0,set:v=>setYearBudget(currentBudgetYear.value,v)});
const budgetEditValue=computed({get:()=>yearlyBudgets.value[budgetEditYear.value]||'',set:v=>setYearBudget(budgetEditYear.value,v)});
const openBudgetSettings=()=>{budgetEditYear.value=currentBudgetYear.value;showSettingsModal.value=true;};
const refreshBudgetYear=()=>{const y=String(new Date().getFullYear());if(y!==currentBudgetYear.value){const old=currentBudgetYear.value;if(selectedYear.value===old)selectedYear.value=y;if(selectedMapYear.value===old)selectedMapYear.value=y;if(budgetEditYear.value===old)budgetEditYear.value=y;currentBudgetYear.value=y;}};
window.addEventListener('focus',refreshBudgetYear);document.addEventListener('visibilitychange',refreshBudgetYear);setInterval(refreshBudgetYear,60000);

// 級距碎碎念邏輯
const budgetNagging = computed(() => {
    if(!yearlyBudget.value)return '設定預算';
    const percent = (currentYearExpense.value / yearlyBudget.value) * 100;
    if (percent >= 100) return "⚠️ 預算炸裂！請開始吃土模式";
    if (percent >= 80) return "🚨 亮紅燈！再買要喝西北風了";
    if (percent >= 50) return "💡 預算過半，請謹慎評估行程";
    return "✨ 預算充裕，記得存錢唷！";
});

// 計算兩點間的球面距離 (Haversine 公式)
const calculateKm = window.IdolPlannerMap.calculateKm;

// 新增：根據年份計算過濾後的點位數量
const filteredMapEventsCount=computed(()=>new Set(mapFilteredEvents.value.filter(validVenueCoords).map(e=>Number(e.lat).toFixed(4)+'_'+Number(e.lng).toFixed(4))).size);
// 更新：totalDistance 也要隨著年份變動
// Annual route estimate: home -> chronologically ordered geocoded events -> home.
// Each calendar year is a separate round trip, including in ALL view.
const distanceForRows = rows => {
    const valid = e => validVenueCoords(e);
    const missing = rows.filter(e => !valid(e)).length;
    const home = recapHomeCoords.value;
    if (!home) return { km: null, missing, homeMissing: true };
    const years = new Map();
    for (const event of rows) {
        if (!valid(event) || !/^\d{4}-/.test(String(event.date || ''))) continue;
        const year = String(event.date).slice(0, 4);
        if (!years.has(year)) years.set(year, []);
        years.get(year).push(event);
    }
    let distance = 0;
    for (const points of years.values()) {
        points.sort((a,b) => String(a.date).localeCompare(String(b.date)) || String(a.time || '').localeCompare(String(b.time || '')));
        let previous = home;
        for (const point of points) {
            const current = [Number(point.lat), Number(point.lng)];
            distance += calculateKm(previous[0],previous[1],current[0],current[1]);
            previous = current;
        }
        distance += calculateKm(previous[0],previous[1],home[0],home[1]);
    }
    return { km: Math.round(distance), missing, homeMissing: false };
};
const mapDistanceDetails=computed(()=>distanceForRows(mapFilteredEvents.value));
const recapDistanceDetails=computed(()=>distanceForRows(events.value.filter(e=>selectedYear.value==='ALL'||String(e.date||'').startsWith(selectedYear.value))));
const totalDistance = computed(() => mapDistanceDetails.value.km);



                const defaultForm = {
                    id: null, title: '', artist: '', date: '', time: '19:00', location: '', 
                    seat: '', color: '#63b3b0', expenses: [], checklist: [], memo: '', lat: null, lng: null,
                    coverUrl: '', sticker: '', activitySources: [],
                    useUrl: false
                };
                const form = ref({ ...defaultForm });
const artistDraft=ref(''),lookupExpanded=ref(false),lookupMessage=ref('');
const lookupDraft=ref({date:'',time:'',location:'',coverUrl:''});
const lookupFields=ref({title:true,date:true,time:true,location:true,coverUrl:false});
const lookupQuery=ref(''),lookupCountry=ref('global'),lookupLoading=ref(false),lookupApiMessage=ref(''),lookupResults=ref([]),lookupSelected=ref(null),lookupChosenArtists=ref([]);
const ACTIVITY_API_BASE='https://glnucmilbncytgvrrjqo.supabase.co/functions/v1/idolplanner-activity-search';
const activityApiAvailable=!!ACTIVITY_API_BASE;
const lookupWarnings=ref([]),lookupYear=ref(''),lookupSort=ref('newest');
const cleanLookupDate=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return '';const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v?v:'';};
const cleanLookupTime=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?v:'';
const cleanLookupText=v=>typeof v==='string'?v.trim().slice(0,500):'';
const cleanLookupResult=x=>{if(!x||!cleanLookupText(x.title))return null;return {...x,title:cleanLookupText(x.title),date:cleanLookupDate(x.date),startTime:cleanLookupTime(x.startTime),venue:{name:cleanLookupText(x.venue?.name)},artists:(Array.isArray(x.artists)?x.artists:[]).map(a=>cleanLookupText(a?.name)).filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).slice(0,50).map(name=>({name}))};};
const sortedLookupResults=computed(()=>lookupResults.value.slice().sort((a,b)=>{if(!a.date!==!b.date)return a.date?-1:1;const cmp=a.date.localeCompare(b.date)||a.startTime.localeCompare(b.startTime);return (lookupSort.value==='oldest'?cmp:-cmp)||a.title.localeCompare(b.title);}));

const cleanActivitySources=raw=>{
 const result=[],seen=new Set();
 for(const x of Array.isArray(raw)?raw:[]){
  if(!x||typeof x.provider!=='string')continue;
  const provider=x.provider.trim().slice(0,80);if(!provider)continue;
  let url='';try{if(typeof x.url==='string'&&x.url.length<=2048){const u=new URL(x.url);if(u.protocol==='https:'&&!u.username&&!u.password)url=u.href;}}catch{}
  const key=JSON.stringify([provider,url]);if(seen.has(key))continue;seen.add(key);
  result.push({provider,url});if(result.length>=20)break;
 }return result;
};
const lookupSources=item=>cleanActivitySources(Array.isArray(item?.sources)&&item.sources.length?item.sources:[item?.source]);
const removeActivitySource=index=>{form.value.activitySources=cleanActivitySources(form.value.activitySources).filter((_,i)=>i!==index);};
let lookupRequestId=0,lookupController=null;
const invalidateLookupResults=()=>{const hadResults=lookupLoading.value||lookupResults.value.length||lookupSelected.value||lookupApiMessage.value;lookupRequestId++;lookupController?.abort();lookupController=null;lookupLoading.value=false;lookupResults.value=[];lookupSelected.value=null;lookupChosenArtists.value=[];lookupWarnings.value=[];lookupMessage.value='';lookupDraft.value={date:'',time:'',location:'',coverUrl:''};lookupApiMessage.value=hadResults?'搜尋條件已變更，請重新搜尋':'';};
watch([lookupQuery,lookupCountry,lookupYear],invalidateLookupResults,{flush:'sync'});
const resetActivityLookup=()=>{lookupSort.value='newest';lookupYear.value='';lookupWarnings.value=[];lookupRequestId++;lookupController?.abort();lookupController=null;lookupLoading.value=false;lookupQuery.value='';lookupCountry.value='global';lookupApiMessage.value='';lookupResults.value=[];lookupSelected.value=null;lookupChosenArtists.value=[];lookupFields.value={title:true,date:true,time:true,location:true,coverUrl:false};lookupDraft.value={date:'',time:'',location:'',coverUrl:''};};
const searchActivityApi=async()=>{
 const q=(lookupQuery.value||form.value.title||artistDraft.value||form.value.artist||'').trim();
 lookupWarnings.value=[];lookupRequestId++;const id=lookupRequestId;lookupController?.abort();lookupController=null;lookupLoading.value=false;lookupResults.value=[];lookupSelected.value=null;lookupChosenArtists.value=[];
 if(lookupYear.value&&(!/^\d{4}$/.test(String(lookupYear.value))||Number(lookupYear.value)<1900||Number(lookupYear.value)>new Date().getFullYear()+5)){lookupApiMessage.value='請輸入有效的四位數年份';return;}
 if(q.length<2){lookupApiMessage.value='請輸入至少兩個字元的活動名稱或藝人';return;}
 if(q.length>100){lookupApiMessage.value='搜尋文字最多 100 個字元';return;}
 if(!ACTIVITY_API_BASE){lookupApiMessage.value='線上活動資料庫尚未啟用，可先使用網頁搜尋';return;}
 lookupLoading.value=true;lookupApiMessage.value='';const controller=new AbortController();lookupController=controller;const timer=setTimeout(()=>controller.abort(),12000);
 try{if(!['TW','global'].includes(lookupCountry.value)){lookupApiMessage.value='此地區尚未支援活動資料庫，可使用網頁搜尋';return;}const {data:sessionData,error:sessionError}=await supabase.auth.getSession();if(id!==lookupRequestId)return;if(sessionError||!sessionData?.session?.access_token){lookupApiMessage.value='請先登入以使用活動資料庫，或改用網頁搜尋';return;}const u=new URL(ACTIVITY_API_BASE);u.searchParams.set('q',q);u.searchParams.set('country',lookupCountry.value);u.searchParams.set('limit','20');if(lookupYear.value)u.searchParams.set('year',String(lookupYear.value));const response=await fetch(u.toString(),{signal:controller.signal,headers:{Authorization:'Bearer '+sessionData.session.access_token,apikey:supabaseKey},cache:'no-store',redirect:'error'});if(!response.ok)throw Error([401,403].includes(response.status)?'登入授權已失效，請確認登入狀態':response.status===503?'此地區的資料庫尚未啟用，或服務暫時無法使用；可改用網頁搜尋':response.status===429?'搜尋次數暫時達上限':'搜尋服務暫時無法使用');const data=await response.json();if(id!==lookupRequestId)return;lookupWarnings.value=Array.isArray(data.warnings)?data.warnings.filter(x=>typeof x==='string').map(x=>x==='文化部 17'?'文化部演唱會':x==='文化部 1'?'文化部音樂表演':x).slice(0,10):[];lookupResults.value=Array.isArray(data.results)?data.results.map(cleanLookupResult).filter(Boolean).slice(0,20):[];lookupApiMessage.value=lookupResults.value.length?'請選擇正確場次，確認資料來源':'目前資料來源未找到場次。可試藝人英文名、縮短關鍵字，或使用網頁搜尋及歷史演出搜尋';}catch(e){if(id===lookupRequestId)lookupApiMessage.value='搜尋失敗：'+(e.name==='AbortError'?'連線逾時':e.message);}finally{clearTimeout(timer);if(id===lookupRequestId){lookupLoading.value=false;lookupController=null;}}
};
const selectLookupResult=item=>{if(!lookupResults.value.includes(item))return;lookupSelected.value=item;lookupChosenArtists.value=[];lookupFields.value={title:true,date:!!item.date,time:!!item.startTime,location:!!item.venue?.name,coverUrl:false};lookupDraft.value={date:item.date||'',time:item.startTime||'',location:item.venue?.name||'',coverUrl:''};lookupMessage.value='';lookupApiMessage.value='請核對來源及勾選要帶入的資料';};
const applySelectedLookup=()=>{
 const item=lookupSelected.value;if(!item||lookupLoading.value||!lookupResults.value.includes(item))return;
 let applied=false;
 if(lookupFields.value.title&&item.title&&(!form.value.title||form.value.title===item.title||confirm('覆蓋原本的活動名稱？'))){form.value.title=item.title;applied=true;}
 if(applyLookupDraft()>0)applied=true;
 if(lookupChosenArtists.value.length){const existing=normalizedArtists(form.value);form.value.artists=Array.from(new Set([...existing,...lookupChosenArtists.value]));form.value.artist=form.value.artists[0]||'';applied=true;}
 if(applied){form.value.activitySources=cleanActivitySources([...cleanActivitySources(form.value.activitySources),...lookupSources(item)]);lookupApiMessage.value='已帶入所選資料及來源，請確認後再儲存';}
 else lookupApiMessage.value='未帶入任何資料，原有來源保留';
};
const normalizedArtists=e=>{
    const raw=Array.isArray(e.artists)&&e.artists.length?e.artists:String(e.artist||'').split(/[、,，;；\n]/);
    const names=raw.map(x=>String(x||'').trim()).filter(Boolean);
    // Compatibility for records split by the previous faulty /\\n/ separator.
    // Only repair the specific adjacent "Mi" + "ho" pair; do not merge arbitrary artists.
    const repaired=[];
    for(let i=0;i<names.length;i++){
        if(names[i]==='Mi'&&names[i+1]==='ho'){repaired.push('Minho');i++;}
        else repaired.push(names[i]);
    }
    return Array.from(new Set(repaired));
};
const addFormArtist=()=>{const a=artistDraft.value.trim();if(!a)return;form.value.artists=Array.from(new Set([...normalizedArtists(form.value),a]));form.value.artist=form.value.artists[0]||'';artistDraft.value='';};
const removeFormArtist=a=>{form.value.artists=normalizedArtists(form.value).filter(x=>x!==a);form.value.artist=form.value.artists[0]||'';};
const activitySearchUrl=()=>{const q=(lookupQuery.value||form.value.title||artistDraft.value||form.value.artist||'').trim();const country=({KR:'한국 공연 콘서트 공식',JP:'日本 ライブ 公演 公式',TW:'台灣 演出 官方'})[lookupCountry.value]||'演出 時間 場館 官方';return 'https://www.google.com/search?q='+encodeURIComponent([q,country,lookupYear.value||form.value.date].filter(Boolean).join(' '));};
const openActivitySearch=()=>{window.open(activitySearchUrl(),'_blank','noopener,noreferrer');};
const openHistoricalSearch=()=>{const q=(lookupQuery.value||form.value.title||artistDraft.value||form.value.artist||'').trim();if(!q){lookupApiMessage.value='請先輸入藝人或活動名稱';return;}const country=({KR:'Korea',JP:'Japan',TW:'Taiwan'})[lookupCountry.value]||'';window.open('https://www.google.com/search?q='+encodeURIComponent(['site:setlist.fm',q,country,lookupYear.value||form.value.date].filter(Boolean).join(' ')),'_blank','noopener,noreferrer');};
const applyLookupDraft=()=>{let n=0;for(const k of ['date','time','location','coverUrl']){const v=String(lookupDraft.value[k]||'').trim();if(!lookupFields.value[k]||!v)continue;if(form.value[k]&&form.value[k]!==v&&!confirm('覆蓋原本的'+({date:'日期',time:'時間',location:'地點',coverUrl:'封面'}[k])+'？'))continue;const oldValue=form.value[k];form.value[k]=v;n++;if(k==='location'&&oldValue!==v){invalidateFormGeo();form.value.lat=null;form.value.lng=null;const matches=favoriteVenues.value.filter(g=>venueName(g).toLowerCase()===v.toLowerCase());if(matches.length===1){useFavoriteVenue(matches[0]);}else{const known=(window.IDOL_VENUES||[]).find(g=>g.label===v);void searchCoordinates(known||null);}}if(k==='coverUrl')form.value.useUrl=true;}lookupMessage.value=n?'已帶入 '+n+' 個欄位，請確認後儲存':'未帶入資料';return n;};

const activityTypes=[['concert','專場演唱會'],['festival','拼盤演唱會／音樂節'],['fanmeeting','見面會'],['birthday','生日會'],['fansign','簽售會／簽名會'],['prerecord','事前錄製'],['broadcast','生放／公開放送'],['other','自訂活動類型'],['unknown','尚未分類']].map(([value,label])=>({value,label}));
const activityCategoryMap=ref({});
const confirmedSeries=ref({});
const rejectedSeries=ref({});
const showSeriesReview=ref(false);
const activityCategoryQuery=ref('');
const activityCategoryFilter=ref('all');
const showActivityCategories=ref(false);
const showCategoryPreview=ref(false);
const useCategoryStats=ref(true);
const formActivityCategory=ref('');
const formCategoryTouched=ref(false);
const formCustomCategory=ref('');
const confirmCategoryStats=()=>{useCategoryStats.value=true;};
const revertCategoryStats=()=>{useCategoryStats.value=true;};
const activityKey=e=>JSON.stringify([String(e.artist||'').trim().toLocaleLowerCase(),String(e.title||'').trim().toLocaleLowerCase()]);
const suggestActivityCategory=title=>{
 const t=String(title||'').toLocaleLowerCase();
 // Exclusions take priority over broad concert/fanmeeting keywords.
 if(/fan[\s-]?sign|fansign|팬사인|サイン会|簽售|签售|簽名會|签名会/.test(t))return 'fansign';
 if(/사전녹화|事前錄製|事前录制|預錄|预录|pre[\s-]?record|prerecord/.test(t))return 'prerecord';
 if(/생방송|生放|公開放送|公开放送|live[\s-]?broadcast|음악방송/.test(t))return 'broadcast';
 if(/birthday|b[\s-]?day|생일|生日會|生日会|生日派對|生日派对|誕生日/.test(t))return 'birthday';
 if(/fan[\s-]?meeting|팬미팅|見面會|见面会|ファンミ|팬콘|fan[\s-]?con/.test(t))return 'fanmeeting';
 if(/festival|music[\s-]?fest|音樂節|音乐节|拼盤|拼盘|페스티벌/.test(t))return 'festival';
 if(/concert|콘서트|演唱會|演唱会|コンサート|world[\s-]?tour/.test(t))return 'concert';
 return 'unknown';
};
const categoryFor=e=>{
 const key=activityKey(e);
 return Object.prototype.hasOwnProperty.call(activityCategoryMap.value,key)?activityCategoryMap.value[key]:'unknown';
};
const activityGroups=computed(()=>{
 const map=new Map();
 events.value.forEach(e=>{const key=activityKey(e);if(!map.has(key))map.set(key,{key,artist:e.artist||'其他',title:e.title||'',count:0,suggested:suggestActivityCategory(e.title),customNames:new Set()});const g=map.get(key);g.count++;if(e.customCategory&&String(e.customCategory).trim())g.customNames.add(String(e.customCategory).trim())});
 return [...map.values()].map(g=>({...g,customNames:[...g.customNames]})).sort((a,b)=>b.count-a.count||a.title.localeCompare(b.title));
});
const filteredActivityGroups=computed(()=>activityGroups.value.filter(g=>{
 const pending=!Object.prototype.hasOwnProperty.call(activityCategoryMap.value,g.key),q=activityCategoryQuery.value.trim().toLocaleLowerCase();
 return (!q||(g.artist+' '+g.title).toLocaleLowerCase().includes(q))&&(activityCategoryFilter.value==='all'||(activityCategoryFilter.value==='unknown'?pending:!pending));
}));
const setActivityGroupCategory=(key,value)=>{if(activityTypes.some(t=>t.value===value))activityCategoryMap.value={...activityCategoryMap.value,[key]:value};};
const confirmSuggestedCategory=g=>setActivityGroupCategory(g.key,activityCategoryMap.value[g.key]||g.suggested);
const activityCategoryPending=computed(()=>activityGroups.value.filter(g=>!Object.prototype.hasOwnProperty.call(activityCategoryMap.value,g.key)).reduce((sum,g)=>sum+g.count,0));

// Series suggestions never change original events or their titles.
// Only same-artist, same-year DAY-number variants are proposed.
const seriesBase=title=>String(title||'').replace(/(?:[\s\[(（【:：-]*)(?:day|d)[\s._-]*0*[1-9][0-9]*(?:[\s\])）】]*)/gi,' ').replace(/\s+/g,' ').trim().toLocaleLowerCase();
const seriesDay=title=>/(?:^|[\s\[(（【:：-])(?:day|d)[\s._-]*0*[1-9][0-9]*(?=$|[\s\])）】])/i.test(String(title||''));
const seriesCandidateGroups=computed(()=>{
 const groups=new Map();
 events.value.forEach(e=>{
  if(!['concert','festival','fanmeeting','birthday'].includes(categoryFor(e)) || !seriesDay(e.title))return;
  const year=String(e.date||'').slice(0,4),base=seriesBase(e.title),artist=String(e.artist||'').trim().toLocaleLowerCase();
  if(!/^\d{4}$/.test(year)||!base||!artist)return;
  const names=normalizedArtists(e);
  const groupArtist=names.length>1?names.map(n=>n.toLocaleLowerCase()).sort().join('、'):artist;
  const id=JSON.stringify([groupArtist,year,base]);
  if(!groups.has(id))groups.set(id,{id,artist:names.length>1?names.join('、'):e.artist,year,base,titles:new Map(),keys:new Set()});
  const g=groups.get(id);g.titles.set(e.title,(g.titles.get(e.title)||0)+1);g.keys.add(activityKey(e));
 });
 return [...groups.values()].filter(g=>g.titles.size>=2).map(g=>({id:g.id,artist:g.artist,year:g.year,base:g.base,titles:[...g.titles.keys()],keys:[...g.keys],count:[...g.titles.values()].reduce((a,b)=>a+b,0),accepted:g.keys.every(k=>confirmedSeries.value[k]===g.id),rejected:!!rejectedSeries.value[g.id]})).filter(g=>!g.accepted&&!g.rejected);
});
const acceptSeries=g=>{
 if(!confirm('確認將這些活動合併為同系列統計？原始行程不會修改。'))return;
 const next={...confirmedSeries.value};
 g.keys.forEach(k=>{next[k]=g.id});
 confirmedSeries.value=next;
 const rejected={...rejectedSeries.value};delete rejected[g.id];rejectedSeries.value=rejected;
};
const rejectSeries=g=>{rejectedSeries.value={...rejectedSeries.value,[g.id]:true};};
const resetSeries=()=>{if(confirm('清除所有系列合併確認與略過紀錄？原始行程不受影響。')){confirmedSeries.value={};rejectedSeries.value={};}};
const seriesStatsKey=e=>{
 const key=activityKey(e);
 // Festivals are event-led: different idols attending the same named festival share a recap group.
 if(categoryFor(e)==='festival')return JSON.stringify(['festival',String(e.date||'').slice(0,4),String(e.title||'').trim().toLocaleLowerCase()]);
 const id=confirmedSeries.value[key];
 if(!id)return key;
 // Keep confirmations scoped to the original artist and year.
 try {const [artist,year,base]=JSON.parse(id);const names=normalizedArtists(e);
  const canonical=names.length>1?names.map(n=>n.toLocaleLowerCase()).sort().join('、'):String(e.artist||'').trim().toLocaleLowerCase();
  // Accept both earlier primary-artist confirmations and new complete-lineup confirmations.
  if((artist===canonical||artist===String(e.artist||'').trim().toLocaleLowerCase())&&year===String(e.date||'').slice(0,4)&&base===seriesBase(e.title)&&seriesDay(e.title))return id;}catch(_){}
 return key;
};

const categoryPreview=computed(()=>{
 const included=new Set(['concert','festival','fanmeeting','birthday']);
 const list=selectedYear.value==='ALL'?events.value:events.value.filter(e=>String(e.date||'').startsWith(String(selectedYear.value)));
 const groups=new Map();
 list.forEach(e=>{
  if(!included.has(categoryFor(e)))return;
  const key=seriesStatsKey(e);
  if(!groups.has(key))groups.set(key,{title:confirmedSeries.value[activityKey(e)]&&categoryFor(e)!=='festival'?seriesBase(e.title):String(e.title||'').trim(),artist:categoryFor(e)==='festival'?'':e.artist||'其他',count:0});
  groups.get(key).count++;
 });
 return {next:[...groups.values()].filter(g=>g.count>1).sort((a,b)=>b.count-a.count)};
});
watch(activityCategoryMap,map=>{localStorage.setItem('idolActivityCategories',JSON.stringify(map));syncToCloud();},{deep:true});
watch(confirmedSeries,map=>{localStorage.setItem('idolConfirmedSeries',JSON.stringify(map));syncToCloud();},{deep:true});
watch(rejectedSeries,map=>{localStorage.setItem('idolRejectedSeries',JSON.stringify(map));syncToCloud();},{deep:true});

                const presetColors = ['#27243B', '#63B3B0', '#C5F442', '#C9A1FF'];
                const customTitle = ref(localStorage.getItem('appTitle') || '追星日記 ✨');
                const appVersion = ref('v1.1.1'); // 更新版本號
                
                // --- FANDOM STATES ---
                const fandoms = ref((()=>{const raw=readFormalSetting('fandomFandoms',[]);return Array.isArray(raw)?raw.filter(x=>x&&typeof x==='object'&&!Array.isArray(x)):[];})());
                const currentFandomIndex = ref(0);
const validFandomColor=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
const fandomColor=f=>validFandomColor(f?.supportColor)?f.supportColor:themeColor.value;
const suggestedArtistColor=computed(()=>{const names=normalizedArtists(form.value);if(names.length!==1)return '';const matches=fandoms.value.filter(f=>String(f.name||'').trim().toLowerCase()===names[0].trim().toLowerCase()&&validFandomColor(f.supportColor));const colors=[...new Set(matches.map(f=>f.supportColor.toLowerCase()))];return colors.length===1?colors[0]:'';});
const defaultFandomForm = {
                    supportColor: '',
                    note: '',
                    name: '',
                    date: '', 
                    sticker: '',
                    coverUrl: '',
                    birthday: '',
                    debutDate: '',
                    useUrl: false
                };
                const fandomForm = ref({...defaultFandomForm});
const fandomRelated=computed(()=>{const index=new Map();for(const e of events.value){for(const name of normalizedArtists(e)){const k=name.trim().toLowerCase();if(!index.has(k))index.set(k,[]);index.get(k).push(e);}}for(const rows of index.values())rows.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));return index;});
const artistKey=n=>String(n||'').trim().toLowerCase();
const artistCards=computed(()=>{const rows=fandoms.value.map((fan,index)=>({fan,index,key:'saved:'+index}));const seen=new Set(rows.map(x=>artistKey(x.fan.name)));for(const e of events.value)for(const name of normalizedArtists(e)){const k=artistKey(name);if(!seen.has(k)){seen.add(k);rows.push({fan:{...defaultFandomForm,name},index:null,key:'auto:'+k});}}return rows;});
const datedArtists=computed(()=>artistCards.value.filter(x=>x.fan.date).sort((a,b)=>String(a.fan.date).localeCompare(String(b.fan.date))||a.fan.name.localeCompare(b.fan.name)));
const undatedArtists=computed(()=>artistCards.value.filter(x=>!x.fan.date).sort((a,b)=>a.fan.name.localeCompare(b.fan.name,'zh-Hant')));
const showUndatedArtists=ref(false);
const undatedArtistQuery=ref('');
const filteredUndatedArtists=computed(()=>undatedArtists.value.filter(x=>artistKey(x.fan.name).includes(artistKey(undatedArtistQuery.value))));
const visibleArtistCards=computed(()=>[...datedArtists.value,...(showUndatedArtists.value?[{key:'undated-header',header:true},...filteredUndatedArtists.value]:[])]);
watch(showUndatedArtists,v=>{if(!v)undatedArtistQuery.value='';});
watch(undatedArtistQuery,()=>{fandomOpen.value=null;});
watch(activeTab,()=>{showUndatedArtists.value=false;fandomOpen.value=null;});
const fandomEvents=fan=>fandomRelated.value.get(String(fan.name||'').trim().toLowerCase())||[];
const fandomEventYear=ref('ALL');const fandomEventYears=fan=>[...new Set(fandomEvents(fan).map(e=>String(e.date||'').slice(0,4)).filter(y=>/^[0-9]{4}$/.test(y)))].sort((a,b)=>Number(b)-Number(a));
const fandomOpen=ref(null);const toggleFandomEvents=i=>{fandomOpen.value=fandomOpen.value===i?null:i;fandomEventYear.value='ALL';};
const fandomVisibleEvents=fan=>fandomEvents(fan).filter(e=>fandomEventYear.value==='ALL'||String(e.date||'').startsWith(fandomEventYear.value));
watch(()=>fandoms.value.length,()=>{fandomOpen.value=null;});

                // --- END FANDOM STATES ---

                const changelogContent = ref([
{"version":"v1.1.1","date":"2026/12/20","items":["【登入】改善 iPhone 主畫面 App 的 Email 登入流程，確認裝置授權後返回 App 即可自動登入。","【登入】保留一般瀏覽器的 Email 登入連結，並提供授權狀態檢查及手動授權備用方式。","【安全】採用短效一次性授權碼及裝置驗證，改善返回 App 與網路恢復時的授權檢查；保留原有帳號及雲端資料。","【場館】點選常見場館搜尋建議後自動搜尋座標，唯一且符合名稱及國家的結果直接帶入，多筆結果由使用者確認；保留收藏場館及手動定位功能。"]},
{"version":"v1.1.0","date":"2026/12/11","items":["【行程與支出】年度預算獨立設定、費用分類與明細、金額隱藏格式統一、常用必帶清單及匯入預覽。","【藝人】最愛藝人與其他藝人分類、搜尋、備註、專屬應援色及相關活動年度篩選。","【地圖】當年度優先、收合摘要、多條件篩選、地點清單、收藏場館、座標校正、場館合併及復原；改善定位彈窗、縮放與足跡回放。","【回顧】每月活動明細、追星里程、出發城市搜尋，保留年度分享圖片版型。","【系統】統一頁面排版與唯讀預覽、簡化自訂主題色、改善圖片上傳與備份還原保護、照片使用量統計及 App 安裝引導。"],"milestones":["2026/11/15｜費用分類、跨年度預算、收藏場館與場館合併","2026/11/16｜藝人備註及每月活動明細","2026/12/02｜藝人分類、共用唯讀預覽、匯入前逐筆預覽","2026/12/03｜地圖座標校正","2026/12/08｜iPhone HEIC／HEIF 圖片相容性"]},
{ 
    version: 'v1.0.6',
    date: '2026/11/02',
    items: [
        '新增 Supabase 雲端自動同步功能，支援多裝置資料備份。',
        '登入機制升級：改用 Email 免密碼快速登入 (Magic Link)。',
    ] 
},
{ 
    version: 'v1.0.5', 
    date: '2025/12/31', 
    items: [
        '新增地圖「追星里程」自動計算，累計所有行程間的移動距離。',
        '新增追星成就「分享長圖」功能，一鍵生成年度回顧美圖。',
        '新增年度追星預算設定與首頁進度條提醒。',
        '優化地圖 UI 佈局與年度篩選功能，並繪製歷史足跡標線。',
        '精細化隱私模式：可獨立切換首頁支出、行程細節與統計數據的金額屏蔽。'
    ] 
},
                    { version: 'v1.0.4', date: '2025/12/08', items: [
                        '新增封面圖片上傳彈性：行程與紀念日表單支援 Base64 檔案上傳（限制 1MB）或貼上圖片 URL 兩種模式。',
                        '優化 Base64 圖片預覽與清除邏輯。',
                        '修正儲存行程/紀念日時，移除非儲存需要的臨時狀態變數（如 useUrl）。',
                    ] },
                    { version: 'v1.0.3', date: '2025/12/06', items: [
                        '優化入坑紀念日卡片排版：將偶像名稱/Emoji和編輯按鈕移到圖片下方，確保所有內容不被圖片疊蓋。',
                        '修正出道日計算邏輯：現在同時顯示「出道年數」和「距離下一個紀念日倒數天數」。',
                        '修復生日/出道日當天，祝賀詞正確顯示，並避免顯示倒數天數。',
                        '修正入坑日卡片在沒有封面圖片時，文字區域會自動佔滿卡片空間，消除留白。'
                    ] },
                    { version: 'v1.0.2', date: '2025/12/05', items: [
                        '新增入坑紀念日編輯功能（鉛筆按鈕）。',
                        '入坑紀念日表單新增生日和出道日分離輸入欄位，並加入日期格式防呆。',
                        '修復票根頁面：去除封面圖上的應援色濾鏡，保持圖片原色。',
                        '優化入坑紀念日卡片：偶像名稱和 Emoji 樣式修正。'
                    ] },
                    { version: 'v1.0.1', date: '2025/12/05', items: [
                        '新增追星儀表板數據（統計場次、花費、熱門本命）。',
                        '新增資料匯入（JSON）和備份功能。',
                        '優化行程頁面搜索功能，提供即將到來和歷史回憶篩選。',
                    ] },
                    { version: 'v1.0.0', date: '2025/12/04', items: [
                        '初始版本發布，支援行程、費用、地圖紀錄。',
                        '新增主題色自適應功能。',
                        '優化加入日曆多選單。'
                    ] },
                ]);
                const saveFandoms = () => {try{localStorage.setItem('fandomFandoms',JSON.stringify(fandoms.value));}catch(e){storageStatus.value='error';storageError.value='本機藝人儲存失敗';}};

                const openFandomModal = () => {
                    isFandomEditing.value = false;
                    editFandomIndex.value = null;
                    fandomForm.value = {...defaultFandomForm, date: '', useUrl: false};
                    showFandomModal.value = true;
                };
                const editFandom = (fandom, index) => {
                    isFandomEditing.value = true;
                    editFandomIndex.value = index;
                    fandomForm.value = {...defaultFandomForm,...JSON.parse(JSON.stringify(fandom))};
                    fandomForm.value.useUrl = (fandom.coverUrl && !fandom.coverUrl.startsWith('data:')) || false;
                    showFandomModal.value = true;
                };

                const closeFandomModal = () => {
                    cancelImageUpload();
                    showFandomModal.value = false;
                    fandomForm.value = {...defaultFandomForm};
                };

                const validateDate = (dateString) => {
                    if (!dateString) return true;
                    const regex = /^\d{4}-\d{2}-\d{2}$/;
                    if (!regex.test(dateString)) {
                        if (/^\d{8}$/.test(dateString)) {
                            const fixedDate = `${dateString.substring(0, 4)}-${dateString.substring(4, 6)}-${dateString.substring(6, 8)}`;
                            const date = new Date(fixedDate);
                            return date instanceof Date && !isNaN(date);
                        }
                        return false;
                    }
                    
                    const date = new Date(dateString);
                    return date instanceof Date && !isNaN(date);
                };

                const renameArtistEverywhere = (oldName,newName) => {
                    const oldKey=artistKey(oldName), nextName=String(newName||'').trim();
                    if(!oldKey||!nextName||oldKey===artistKey(nextName))return;
                    const affected=[];
                    for(const e of events.value){
                        const beforeNames=normalizedArtists(e);
                        if(!beforeNames.some(n=>artistKey(n)===oldKey))continue;
                        const beforeKey=activityKey(e);
                        affected.push({event:e,beforeKey,beforeCategory:activityCategoryMap.value[beforeKey],beforeSeries:confirmedSeries.value[beforeKey]});
                        const afterNames=beforeNames.map(n=>artistKey(n)===oldKey?nextName:n).filter((n,i,a)=>a.findIndex(x=>artistKey(x)===artistKey(n))===i);
                        e.artists=afterNames;
                        e.artist=afterNames[0]||'';
                    }
                    if(!affected.length)return;
                    const nextCategories={...activityCategoryMap.value};
                    const nextConfirmed={...confirmedSeries.value};
                    const nextRejected={...rejectedSeries.value};
                    for(const row of affected){
                        const afterKey=activityKey(row.event);
                        if(row.beforeCategory!==undefined && nextCategories[afterKey]===undefined)nextCategories[afterKey]=row.beforeCategory;
                        if(afterKey!==row.beforeKey)delete nextCategories[row.beforeKey];
                        if(row.beforeSeries){
                            let afterSeries=row.beforeSeries;
                            try{
                                const parsed=JSON.parse(row.beforeSeries);
                                const names=normalizedArtists(row.event);
                                if(Array.isArray(parsed)&&parsed.length===3)afterSeries=JSON.stringify([names.length>1?names.map(n=>n.toLocaleLowerCase()).sort().join('、'):String(row.event.artist||'').trim().toLocaleLowerCase(),parsed[1],parsed[2]]);
                            }catch(_){}
                            nextConfirmed[afterKey]=afterSeries;
                            if(afterKey!==row.beforeKey)delete nextConfirmed[row.beforeKey];
                            if(nextRejected[row.beforeSeries]){nextRejected[afterSeries]=true;if(afterSeries!==row.beforeSeries)delete nextRejected[row.beforeSeries];}
                        }
                    }
                    activityCategoryMap.value=nextCategories;
                    confirmedSeries.value=nextConfirmed;
                    rejectedSeries.value=nextRejected;
                };

                const addFandom = () => {if(isInitializing.value||loadError.value||backupBusy.value)return alert('資料尚未就緒，請先確認備份');
                    if(imageUploadBusy.value)return alert('請等待圖片處理完成再儲存。');
                    if (!fandomForm.value.name.trim()) {
                        return alert('錯誤：偶像名稱不能為空！');
                    }


                    if (fandomForm.value.date && !validateDate(fandomForm.value.date)) {
                        return alert('錯誤：入坑日期格式無效！請使用 YYYY-MM-DD 格式。');
                    }
                    if (fandomForm.value.birthday && !validateDate(fandomForm.value.birthday)) {
                        return alert('錯誤：生日日期格式無效！請使用 YYYY-MM-DD 格式。');
                    }
                    if (fandomForm.value.debutDate && !validateDate(fandomForm.value.debutDate)) {
                        return alert('錯誤：出道日期格式無效！請使用 YYYY-MM-DD 格式。');
                    }

                    const fandomToSave = JSON.parse(JSON.stringify(fandomForm.value));
                    fandomToSave.name=fandomToSave.name.trim();if(fandoms.value.some((f,i)=>i!==editFandomIndex.value&&artistKey(f.name)===artistKey(fandomToSave.name)))return alert('此藝人已有設定');
                    delete fandomToSave.useUrl;
                    if(fandomToSave.supportColor&&!validFandomColor(fandomToSave.supportColor))return alert('請輸入有效 HEX 色碼，例如 #63B3B0');

                    if(isFandomEditing.value && editFandomIndex.value !== null) {
                        const previousName=String(fandoms.value[editFandomIndex.value]?.name||'').trim();if(previousName&&artistKey(previousName)!==artistKey(fandomToSave.name)){if(!confirm('同步更新相關行程的藝人名稱？'))return;renameArtistEverywhere(previousName,fandomToSave.name);}
                        fandoms.value[editFandomIndex.value] = fandomToSave;
                    } else {
                        fandoms.value.push(fandomToSave);
                    }
                    saveFandoms();
                    closeFandomModal();
                };

                const removeFandom = (index) => {
                    if (confirm('確定要刪除這個入坑紀念日嗎？此操作無法恢復。')) {
                        fandoms.value.splice(index, 1);
                        saveFandoms();
                    }
                };
                // 初始化 Supabase 客戶端
const supabaseUrl = 'https://glnucmilbncytgvrrjqo.supabase.co';
const supabaseKey = 'sb_publishable__MO1vZsdaOEP69qyaLbloA_D2Oal_Cr';
const supabase = window.supabase.createClient(supabaseUrl, supabaseKey, {auth:{flowType:appLoginMode?'pkce':'implicit',detectSessionInUrl:!appLoginMode}});

// 範例：雲端同步開關（可以做個按鈕切換，或預設自動背景同步）
// 當畫面有異動時，除了原本的 localStorage，也能自動備份到 Supabase

const lastSyncTime = ref(''); // 宣告時間變數

/* 舊版同步邏輯，已停用
const syncToCloud = async (dataToSync) => {
    if (!currentUser.value) return;
    
    try {
        const currentTimeISO = new Date().toISOString();
        
        const { error } = await supabase
            .from('idol_events')
            .upsert({ 
                user_id: currentUser.value.id, 
                event_data: dataToSync,
                updated_at: currentTimeISO
            }, { 
                onConflict: 'user_id' 
            });

        if (!error) {
            // 成功同步後，把時間轉成好看的格式顯示在畫面上
            lastSyncTime.value = new Date(currentTimeISO).toLocaleTimeString();
        } else {
            console.error("雲端同步失敗:", error.message);
        }
    } catch (err) {
        console.error("同步發生異常:", err);
    }
};


*/
let cloudSyncTimer = null;
let cloudWriteQueue = Promise.resolve();
const syncToCloud = () => {
    if (storageStatus.value==='error'||isInitializing.value || !cloudReady.value || !currentUser.value) return;
    clearTimeout(cloudSyncTimer);
    cloudSyncTimer = setTimeout(() => {
        if (storageStatus.value==='error'||isInitializing.value || !cloudReady.value || !currentUser.value) return;
        const userId = currentUser.value.id;
        const snapshot = {
            schemaVersion: 3,
            activityCategories: JSON.parse(JSON.stringify(activityCategoryMap.value)),
            confirmedSeries: JSON.parse(JSON.stringify(confirmedSeries.value)),
            rejectedSeries: JSON.parse(JSON.stringify(rejectedSeries.value)),
            events: JSON.parse(JSON.stringify(events.value)),
            fandoms: JSON.parse(JSON.stringify(fandoms.value)),
            customTitle: customTitle.value,
            themeColor: themeColor.value,
            yearlyBudget: yearlyBudget.value,
            yearlyBudgets: {...yearlyBudgets.value},
                                favoriteVenues: JSON.parse(JSON.stringify(favoriteVenues.value)),
                                commonChecklist: [...commonChecklist.value],
            expenseCategories: JSON.parse(JSON.stringify(expenseCategories.value)),
            expenseRules: {...expenseRules.value},
        };
        cloudWriteQueue = cloudWriteQueue.catch(console.error).then(async () => {
            if (storageStatus.value==='error'||isInitializing.value||loadError.value||!cloudReady.value||!cloudRevision||!currentUser.value||currentUser.value.id!==userId) return;
            // A zero-event snapshot must never silently replace an existing populated backup.
            if (cloudBaselineCount > 0 && snapshot.events.length === 0) {
                cloudReady.value = false;
                alert('已停止同步：目前行程為 0 筆，雲端原有資料不會被清空。請重新載入雲端資料。');
                return;
            }
            try {
                const expectedRevision = cloudRevision;
                const now = new Date().toISOString();
                // Compare-and-swap: only update the exact revision loaded by this device.
                const { data: updated, error } = await supabase.from('idol_events')
                    .update({ event_data: snapshot, updated_at: now })
                    .eq('user_id', userId).eq('updated_at', expectedRevision)
                    .select('updated_at').maybeSingle();
                if (error) throw error;
                if (!updated) throw new Error('其他裝置已更新備份，或雲端版本已改變');
                // Read back and compare the full snapshot, not just the displayed timestamp.
                const { data: confirmed, error: readError } = await supabase.from('idol_events')
                    .select('event_data,updated_at').eq('user_id', userId).maybeSingle();
                if (readError) throw readError;
                const canonical = value => JSON.stringify(value, (key, v) =>
                    v && typeof v === 'object' && !Array.isArray(v)
                        ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
                const actual = typeof confirmed?.event_data === 'string'
                    ? JSON.parse(confirmed.event_data) : confirmed?.event_data;
                if (!confirmed || confirmed.updated_at !== updated.updated_at ||
                    canonical(actual) !== canonical(snapshot)) {
                    throw new Error('寫入後讀回驗證不一致，可能有其他裝置更新');
                }
                cloudRevision = updated.updated_at;
                cloudBaselineCount = snapshot.events.length;
                lastSyncTime.value = new Date(updated.updated_at).toLocaleString('zh-TW');
            } catch (error) {
                cloudReady.value = false;
                console.error('雲端備份已停止，請重新讀取:', error);
                alert('雲端同步未確認成功，已停止後續覆寫。請保留本機資料並重新載入雲端。');
            }
        });
    }, 1200);
};
/* 舊版重複監聽，已停用
// 讓原本的 watch 多執行一個雲端備份（或保留 localStorage 不變）
watch(events, (newVal) => {
    localStorage.setItem('idolEvents', JSON.stringify(newVal)); // 保留你原本的
    syncToCloud(newVal); // 默默在背景自動上傳雲端備份！
}, { deep: true });
  // 🌟 整合唯一的 onMounted，確保開機時正確讀取資料並關閉防護
onMounted(async () => {
    // 1. 先檢查登入狀態並嘗試從 Supabase 雲端抓取資料
    await checkUserAndFetchData();
    
    // 2. 如果雲端沒有資料，才退回讀取手機本機的 localStorage 作為備份
    if (!events.value || events.value.length === 0) {
        const savedEvents = localStorage.getItem('idolEvents');
        if (savedEvents) {
            try {
                events.value = JSON.parse(savedEvents);
            } catch (e) {
                console.error("解析本機資料失敗", e);
            }
        }
    }

    if (!currentUser.value) {try {activityCategoryMap.value=JSON.parse(localStorage.getItem('idolActivityCategories')||'{}')} catch(e){console.warn(e)}}
    if (!currentUser.value) {try {confirmedSeries.value=JSON.parse(localStorage.getItem('idolConfirmedSeries')||'{}');rejectedSeries.value=JSON.parse(localStorage.getItem('idolRejectedSeries')||'{}')}catch(e){console.warn(e)}}
    // New category-based recap is enabled by default; users can still switch back in Settings.
    useCategoryStats.value=true;
    localStorage.setItem('idolUseCategoryStats','true');
    // 3. 🌟 關鍵：資料載入完成後，等待 0.5 秒再解除防護，防止自動覆蓋！
    setTimeout(() => {
        isInitializing.value = false;
    }, 500);
});
                
                watch(customTitle, (newVal) => localStorage.setItem('appTitle', newVal));
                watch(events, (newVal) => localStorage.setItem('idolEvents', JSON.stringify(newVal)), { deep: true });
                watch(themeColor, (newVal) => localStorage.setItem('idolTheme', newVal));
                
// 🌟 讓修改 App 標題時，同時存本機並備份到雲端
watch(customTitle, (newVal) => {
    localStorage.setItem('appTitle', newVal);
    syncToCloud({
        events: events.value,
        fandoms: fandoms.value,
        customTitle: newVal,
        yearlyBudget: yearlyBudget.value,
        themeColor: themeColor.value,
        updated_at: new Date().toISOString()
    });
});

// 行程原本的 watch（保留並加上雲端備份）
watch(events, (newVal) => {
    localStorage.setItem('idolEvents', JSON.stringify(newVal));
    syncToCloud(events.value); 
}, { deep: true });

// 🌟 讓修改主題顏色時，同時存本機並備份到雲端
watch(themeColor, (newVal) => {
    localStorage.setItem('idolTheme', newVal);
    syncToCloud({
        events: events.value,
        fandoms: fandoms.value,
        customTitle: customTitle.value,
        yearlyBudget: yearlyBudget.value,
        themeColor: newVal,
        updated_at: new Date().toISOString()
    });
});

// 🌟 讓修改年度預算時，同時存本機並備份到雲端
watch(yearlyBudget, (newVal) => {
    localStorage.setItem('idolYearlyBudget', newVal);
    syncToCloud({
        events: events.value,
        fandoms: fandoms.value,
        customTitle: customTitle.value,
        yearlyBudget: newVal,
        themeColor: themeColor.value,
        updated_at: new Date().toISOString()
    });
});


*/
onMounted(async () => {
    const result = await checkUserAndFetchData();
    loadError.value = result.status === 'error';
    if (result.status === 'signed_out') {
        try {
            const saved = JSON.parse(localStorage.getItem('idolGuestEvents') || localStorage.getItem('idolEvents') || '[]');
            if (!Array.isArray(saved)||saved.some(e=>!e||typeof e!=='object'||Array.isArray(e))) throw Error('行程格式異常');
            events.value = saved;
        } catch (error) {
            console.error('訪客暫存資料無法解析:', error);loadError.value=true;storageStatus.value='error';storageError.value='原有行程無法讀取，已停止自動儲存';
        }
        // The active startup path must restore the guest's full local settings,
        // not just their events. Do not overwrite these keys with empty defaults.
        for (const [key, target] of [
            ['idolActivityCategories', activityCategoryMap],
            ['idolConfirmedSeries', confirmedSeries],
            ['idolRejectedSeries', rejectedSeries]
        ]) {
            try {
                const stored = localStorage.getItem(key);
                if (stored !== null) {
                    const parsed = JSON.parse(stored);
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) target.value = parsed;
                }
            } catch (error) {
                console.warn('訪客設定讀取失敗：' + key, error);
            }
        }
    }
    await nextTick();
    isInitializing.value = false;
});
const retryCloudLoad = async () => {
    isInitializing.value = true;
    loadError.value = false;
    const result = await checkUserAndFetchData();
    loadError.value = result.status === 'error';
    await nextTick();
    isInitializing.value = false;
};
watch(events, (value) => {
    if(isInitializing.value||loadError.value)return;
    try{localStorage.setItem(currentUser.value ? 'idolEvents' : 'idolGuestEvents', JSON.stringify(value));}catch(e){storageStatus.value='error';storageError.value='本機行程儲存失敗';return;}
    syncToCloud();
}, { deep: true });
watch(fandoms, (value) => {
    if(isInitializing.value||loadError.value)return;
    try{localStorage.setItem('fandomFandoms', JSON.stringify(value));}catch(e){storageStatus.value='error';storageError.value='本機藝人儲存失敗';return;}
    syncToCloud();
}, { deep: true });
watch(customTitle, (value) => {
    localStorage.setItem('appTitle', value);
    syncToCloud();
});
watch(themeColor, (value) => {
    localStorage.setItem('idolTheme', value);
    syncToCloud();
});
watch(yearlyBudgets,()=>{localStorage.setItem('idolYearlyBudgets',JSON.stringify(yearlyBudgets.value));localStorage.setItem('idolYearlyBudget',String(yearlyBudget.value));syncToCloud();},{deep:true});

// 新增此段落：監聽地圖年份篩選
watch([selectedMapYear,selectedMapArtist,selectedMapCategory], () => {
    if (activeTab.value === 'map') {
        nextTick(() => { initMap(true); });
    }
});

watch(activeTab, (newTab) => {
    if (newTab === 'map') {
        nextTick(() => { initMap(); });
    }
});

                const adjustColor = (color, amount) => {
                    let hex = color.replace('#', '');
                    if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
                    const num = parseInt(hex, 16);
                    let r = (num >> 16) + amount;
                    let g = ((num >> 8) & 0x00FF) + amount;
                    let b = (num & 0x0000FF) + amount;
                    r = Math.min(255, Math.max(0, r));
                    g = Math.min(255, Math.max(0, g));
                    b = Math.min(255, Math.max(0, b));
                    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
                };
                
                const isColorLight = (color) => {
                    let hex = color.replace('#', '');
                    if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
                    const r = parseInt(hex.substring(0, 2), 16);
                    const g = parseInt(hex.substring(2, 4), 16);
                    const b = parseInt(hex.substring(4, 6), 16);
                    const hsp = Math.sqrt(0.299 * (r * r) + 0.587 * (g * g) + 0.114 * (b * b));
                    return hsp > 180;
                };

                const cssVars = computed(() => ({
                    '--primary-color': themeColor.value,
                    '--primary-dark': adjustColor(themeColor.value, -30),
                    '--primary-light': adjustColor(themeColor.value, 150)
                }));
                const getEventColor = (event) => (!event.color || event.color === '') ? themeColor.value : event.color;
                const isThemeColorLight = computed(() => isColorLight(themeColor.value));
                const headerTextColor = computed(() => isThemeColorLight.value ? 'text-slate-800' : 'text-white');
                const calculateFandomDays = (dateStr) => {
                    if (!dateStr || !validateDate(dateStr)) return 0;
                    const start = new Date(dateStr);
                    const today = new Date();
                    const diffTime = today.getTime() - start.getTime();
                    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
                    return diffDays > 0 ? diffDays : 0;
                };

                const calculateDaysToNextDate = (dateStr) => {
                    if (!dateStr || !validateDate(dateStr)) return 'N/A';
                    const dateParts = dateStr.split('-');
                    const month = Number(dateParts[1]);
                    const day = Number(dateParts[2]);
                    
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);
                    let nextDate = new Date(today.getFullYear(), month - 1, day);
                    nextDate.setHours(0, 0, 0, 0);
                    
                    if (nextDate.getTime() < today.getTime()) {
                        nextDate.setFullYear(today.getFullYear() + 1);
                    }
                    
                    const diffTime = nextDate.getTime() - today.getTime();
                    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

                    if (diffDays === 0) return 0;
                    return diffDays;
                };

                const calculateYearsAndDaysSinceDebut = (dateStr) => {
                    if (!dateStr || !validateDate(dateStr)) return 'N/A';
                    const debut = new Date(dateStr);
                    const today = new Date();
                    today.setHours(0, 0, 0, 0);

                    let years = today.getFullYear() - debut.getFullYear();
                    const hasPassed = (today.getMonth() > debut.getMonth() || (today.getMonth() === debut.getMonth() && today.getDate() >= debut.getDate()));
                    if (!hasPassed) {
                        years--;
                    }
                    
                    let lastAnniversary = new Date(today.getFullYear(), debut.getMonth(), debut.getDate());
                    if (lastAnniversary.getTime() > today.getTime()) {
                        lastAnniversary.setFullYear(today.getFullYear() - 1);
                    }
                    lastAnniversary.setHours(0, 0, 0, 0);
                    const diffDays = Math.floor((today.getTime() - lastAnniversary.getTime()) / (1000 * 60 * 60 * 24));

                    if (years < 0) return '尚未出道';
                    if (years === 0) return `第 ${diffDays} 天`;
                    
                    return `${years} 年又 ${diffDays} 天`;
                };
                const getBirthdayCongrats = (name) => {
                    const messages = [
                        `🎂 今天是 ${name} 的生日！願你比誰都幸福！✨`,
                        `🌟 Happy Birthday, ${name}！你是最閃亮的星！💖`,
                        `🎉 ${name} 生日快樂！謝謝你為平凡日子帶來那麼多光亮！☀️`,
                        `💖 今天的蛋糕與祝福都留給 ${name}！生日快樂！🎂`,
                        `🎁 專屬 ${name} 的日子！願你每天都充滿喜悅！🥳`,
                        `🎈 ${name} 的生日鐘聲響起！讓我們一起慶祝！🥂`,
                        `🍰 願 ${name} 的夢想都能實現，生日快樂！🚀`,
                        `✨ 為了 ${name} 準備的驚喜，生日快樂！🎁`,
                        `🎊 世界上最可愛的 ${name} 生日快樂！永遠支持你！💪`,
                        `🥂 為 ${name} 的新一歲乾杯！願未來有更多好消息！🎂`,
                        `💌 給 ${name} 的生日信，字字句句都是愛！生日快樂！🥰`,
                        `🎤 ${name} 的歌聲是最好的禮物，生日快樂！🎵`,
                        `👑 ${name} 生日快樂！願你一直自在地閃閃發光！💎`,
                        `🌈 願 ${name} 的每一天都如彩虹般絢爛！生日快樂！🎂`,
                        `🥳 今天是 ${name} 的節日！一起嗨翻全場！狂歡！🎈`,
                        `💐 ${name} 生日快樂！願你被鮮花和愛意包圍！🌸`,
                        `🍀 願幸運與 ${name} 同在，生日快樂！永遠健康！💪`,
                        `🌙 ${name} 是我們夜空中的月亮，生日快樂！✨`,
                        `💌 ${name} 生日快樂！請收下我們最真摯的祝福！🎁`,
                        `🎤 ${name} 的生日舞台，我們永遠在台下應援！🌟`,
                        `✨ 願 ${name} 永遠保持初心，閃耀如鑽石！生日快樂！💎`,
                        `💖 ${name} 的生日，我的心跳因你加速！🎂`,
                        `🌷 ${name} 生日快樂！新的一歲也要平安健康，做自己喜歡的事。`,
                        `📸 ${name} 的生日又到啦！今天就用喜歡的照片和回憶慶祝吧！`,
                        `🎵 願 ${name} 新的一歲有喜歡的音樂、舞台和滿滿的好心情！`,
                    ];
                    return messages[Math.floor(Math.random() * messages.length)];
                };

                const getDebutCongrats = (name) => {
                    const messages = [
                        `🎉 恭喜 ${name} 出道紀念日！感謝你選擇這條路！💖`,
                        `🎤 ${name} 出道日快樂！你值得所有掌聲與愛！🌟`,
                        `🏆 這是 ${name} 的里程碑！出道日快樂！未來繼續發光！✨`,
                        `🌟 遇見 ${name} 是最美的意外！出道日快樂！🥂`,
                        `🚀 ${name} 出道紀念日！夢想啟航，一路順風！🎈`,
                        `💖 ${name} 出道紀念日快樂！謝謝一路帶來的音樂與感動！💪`,
                        `✨ ${name} 永遠是舞台上的焦點，出道日快樂！🥳`,
                        `🍾️ 為 ${name} 的出道和無數的汗水致敬！出道快樂！🥂`,
                        `🌈 ${name} 出道紀念日快樂！我們的愛將與你並肩！🥰`,
                        `💎 ${name} 耀眼出道！願你的光芒永不熄滅！💎`,
                        `🎤 感謝 ${name} 的音樂與力量，出道日快樂！🎵`,
                        `🥳 這是屬於 ${name} 和粉絲的狂歡日！出道快樂！🎉`,
                        `💐 ${name} 出道紀念日！每一步都充滿意義！🌸`,
                        `💪 ${name} 繼續衝！我們永遠是你的後盾！出道快樂！💯`,
                        `💌 給 ${name} 最真誠的祝福，出道日快樂！🎁`,
                        `✨ ${name} 出道紀念日快樂！願往後每個舞台都閃閃發光！🎤`,
                        `💖 ${name} 出道日，我的心跳因你加速！🔥`,
                        `🎤 願 ${name} 的歌聲響徹每個角落，出道快樂！🌟`,
                        `👑 ${name} 帶著光環誕生，出道日快樂！永遠閃耀！✨`,
                        `🎊 ${name} 辛苦了！所有的努力都值得，出道快樂！🎉`,
                        `🥳 今天是 ${name} 夢想成真的日子，我們一起見證！🎈`,
                        `🌟 ${name} 出道日快樂！願你被愛與幸福包圍！💖`,
                        `🎬 又迎來 ${name} 的出道紀念日！一起回味最喜歡的舞台吧。`,
                        `🌷 ${name} 出道週年快樂！一路走來的每一步，都值得好好紀念。`,
                        `🎧 謝謝 ${name} 帶來那麼多好作品，期待下一次精彩的演出！`,
                    ];
                    return messages[Math.floor(Math.random() * messages.length)];
                };


                const fandomMessageStatic = (fandom) => {
                    const diffDays = calculateFandomDays(fandom.date);
                    const name = fandom.name;
                    const messages = [
                        `🎉 恭喜！這是你追隨 ${name} 的第 [DAYS] 天！`,
                        `${name} 陪你走過 [DAYS] 個閃耀的日子！🌟`,
                        `💖 追隨 ${name} 的腳步，堅持了 [DAYS] 天，你超棒！`,
                        `恭喜！你與 ${name} 的愛意已經累積到第 [DAYS] 個日子囉！🥰`,
                        `時間證明了愛意！你已經為 ${name} 應援 [DAYS] 天！💪`,
                        `無論晴雨，你對 ${name} 的熱愛已經持續 [DAYS] 天！☀️`,
                        `每個應援的瞬間都值得收藏！喜歡 ${name} 的第 [DAYS] 天也要閃閃發光！🌈`,
                        `對 ${name} 的喜歡已經持續 [DAYS] 天，熱情還是滿滿的！🔥`,
                        `數不清的星光，匯集成 [DAYS] 個愛 ${name} 的日子！✨`,
                        `因為喜歡 ${name}，平凡的日子也有了值得紀念的理由。第 [DAYS] 天快樂！💫`,
                        `第 [DAYS] 天，依然是那個讓你心動的 ${name}！❤️`,
                        `追星這場幸福的長跑，已經來到第 [DAYS] 天！繼續和 ${name} 一起向前吧！🏃‍♀️`,
                        `為了 ${name}，你已經變成了最棒的自己，持續了 [DAYS] 天！💯`,
                        `每一天都像初見一樣心動！與 ${name} 相伴的 [DAYS] 天！悸動！😍`,
                        `喜歡 ${name} 的 [DAYS] 天裡，一定收藏了不少快樂吧！🥳`,
                        `這就是追星的浪漫！回頭一看，喜歡 ${name} 已經 [DAYS] 天了！✨`,
                        `還記得當初入坑 ${name} 的那一刻嗎？不知不覺已經 [DAYS] 天了！🥹💖`,
                        `讓 ${name} 的音樂陪伴生活，不知不覺已經 [DAYS] 天了！🎧`,
                        `為 ${name} 應援的第 [DAYS] 天，謝謝一直保有熱情的自己！💪`,
                        `那些為 ${name} 心動的日子，累積成了 [DAYS] 天的珍貴回憶！💎`,
                        `這份浪漫持續了 [DAYS] 天，願你與 ${name} 永遠熱戀 🌹`, 
                        `因為遇見 ${name}，這 [DAYS] 天的生活都發著光 ✨`, 
                        `喜歡 ${name} 的第 [DAYS] 天，仍然有新的回憶值得期待！💎`,
                        `不知不覺已經入坑 [DAYS] 天！當初那個心動瞬間還記得嗎？🥹`,
                        `第 [DAYS] 天打卡成功！對 ${name} 的喜歡今天也準時報到。💌`,
                        `從一首歌、一個舞台開始，和 ${name} 的故事走到了第 [DAYS] 天。🎶`,
                        `原來喜歡 ${name} 已經 [DAYS] 天！日子過得快，回憶卻越來越多。📸`,
                        `追星進度更新：喜歡 ${name} 第 [DAYS] 天，心動仍在持續。💗`,
                        `有些日子因為 ${name} 而特別。今天是入坑第 [DAYS] 天！🌷`,
                        `謝謝當初決定入坑的自己，才能累積和 ${name} 有關的 [DAYS] 天回憶。✨`,
                        `第 [DAYS] 天，願喜歡 ${name} 這件事繼續帶來剛剛好的快樂。🌙`
                    ];
                    const randomIndex = Math.floor(Math.random() * messages.length);
                    const messageTemplate = messages[randomIndex];
                    return {
                        message: messageTemplate.replace(/\[DAYS\]/g, diffDays), 
                        days: diffDays
                    };
                };

                const fandomMessage = computed(() => { 
                    if (fandoms.value.length === 0 || fandoms.value.every(f => !f.date)) {
                        return "👋 點擊設定，開始你的入坑紀念日紀錄！";
                    }
                    
                    const activeFandoms = fandoms.value.filter(f => f.date);
                    if (activeFandoms.length === 0) return "👋 點擊設定，開始你的入坑紀念日紀錄！";

                    const currentFandom = activeFandoms[currentFandomIndex.value % activeFandoms.length];

                    const { message, days } = fandomMessageStatic(currentFandom);
                    
                    if (activeFandoms.length > 1) {
                        setTimeout(() => {
                            currentFandomIndex.value = (currentFandomIndex.value + 1) % activeFandoms.length;
                        }, 5000);
                    }
                    
                    return message;
                });
                
                const greetingMessage = computed(() => {
                    const hour = new Date().getHours();
                    const msgs = [
                        "無論多遠，心都在一起 💖", 
                        "存錢是為了更好的相遇 💰", 
                        "今天也要好好生活，期待下一次見面 ✨", 
                        "你的應援是他們的光 🌟",
                        "每一天都是通往幸福的倒數！🚀",
                        "為愛奔跑的你，最閃耀！💫",
                        "喜歡的心情繼續收藏，期待下一次見面 ❤️",
                        "追星的快樂很珍貴，也別忘了照顧自己！💯",
                        "今天也充滿元氣，為了見到最愛的人而努力💪",
                        "為了見到最愛的人，今天也要充滿元氣 💪",
                        "把想念化作動力，迎接下一個舞台 🎤",
                        "你是這場愛意長跑中最勇敢的選手 🏃‍♀️",
                        "所有的等待，都會在見面那一刻釋放 ✨",
                        "下一場還沒決定？先把想看的舞台記下來 🎫",
                        "喜歡的歌單一播放，追星能量又回來了 🎧",
                        "不用每場都到，喜歡的心意一樣珍貴 💗",
                        "回憶會慢慢累積，生活也要好好過 🌷",
                        "今天也為下一次相見保留一點期待 ✨"

                    ];
                    let baseMsg = hour < 12 ? "早安！" : hour < 18 ? "午安！" : "晚安！";
                    return baseMsg + msgs[Math.floor(Math.random() * msgs.length)];
                });
                const filteredEvents = computed(() => {
                    const today = new Date().toLocaleDateString('sv-SE');
                    let sorted = [...events.value].sort((a, b) => new Date(a.date) - new Date(b.date));
                    
                    if (searchQuery.value) {
                        const query = searchQuery.value.trim().toLocaleLowerCase();
                        return sorted.filter(e =>
                            String(e.title || '').toLocaleLowerCase().includes(query) ||
                            normalizedArtists(e).some(name => name.toLocaleLowerCase().includes(query)) ||
                            String(e.location || '').toLocaleLowerCase().includes(query)
                        ).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
                    }

                    return viewMode.value === 'upcoming' 
                        ? sorted.filter(e => e.date >= today) 
                        : sorted.filter(e => e.date < today).reverse();
                });

                const upcomingCount = computed(() => events.value.filter(e => e.date >= new Date().toLocaleDateString('sv-SE')).length);
                const currentYearExpense = computed(() => {
                    const y = currentBudgetYear.value;
                    return events.value.filter(e => String(e.date||'').startsWith(y)).reduce((sum, e) => sum + calculateTotal(e.expenses), 0);
                });
const availableYears = computed(() => {
    const currentYear = currentBudgetYear.value;
    const years = new Set(events.value.map(e => {
        const match = String(e.date||'').match(/^(\d{4})/);
        return match ? match[1] : null;
    }).filter(y => y !== null));

    years.add(currentYear); 
   return Array.from(years).sort((a, b) => b - a);
});

const budgetYears=computed(()=>[...new Set([...availableYears.value,...Object.keys(yearlyBudgets.value),String(Number(currentBudgetYear.value)+1)])].sort((a,b)=>Number(b)-Number(a)));
const defaultExpenseCategories=[{name:'票券',keywords:'門票,票券,ticket,票價'},{name:'交通',keywords:'交通,機票,車票,計程車,捷運,高鐵,uber,flight,train,巴士,公車,地鐵,租車,接駁,行李費,機場快線'},{name:'住宿',keywords:'住宿,飯店,旅館,hotel,酒店,民宿,airbnb'},{name:'周邊',keywords:'周邊,週邊,專輯,手燈,merch,小卡,應援棒,娃娃,寫真,應援物,md'},{name:'其他',keywords:'其他,餐飲,餐費,餐點,飲食,飲料,網卡,sim,esim,旅遊保險'}];
const cleanExpenseCategories=raw=>{const seen=new Set(['未分類支出']);return (Array.isArray(raw)?raw:defaultExpenseCategories).filter(x=>x&&typeof x.name==='string'&&x.name.trim()&&!seen.has(x.name.trim())&&seen.add(x.name.trim())).map(x=>({name:x.name.trim(),keywords:String(x.keywords||''),systemKey:x.systemKey|| (defaultExpenseCategories.some(d=>d.name===x.name.trim())?x.name.trim():'')}));};
const expenseCategories=ref(cleanExpenseCategories(readFormalSetting('idolExpenseCategories',null)));
const expenseLabels=computed(()=>[...expenseCategories.value.map(x=>x.name),'未分類支出']);
watch(expenseCategories,v=>localStorage.setItem('idolExpenseCategories',JSON.stringify(v)),{deep:true});
const showExpenseManager=ref(false),expenseDraft=ref([]),expenseTransfers=ref({});
const openExpenseManager=()=>{expenseDraft.value=expenseCategories.value.map(x=>({...x,original:x.name}));expenseTransfers.value={};expenseRemoved.value=[];showExpenseManager.value=true;};
const expenseUndo=ref(null),expenseRemoved=ref([]);
try{expenseUndo.value=JSON.parse(localStorage.getItem('idolExpenseUndo')||'null')}catch(e){}
const removeExpenseDraft=i=>{const x=expenseDraft.value[i];if(!x)return;if(!confirm('確定移除分類「'+x.name+'」？原始支出不會刪除。'))return;expenseRemoved.value.push({row:{...x},index:i});expenseDraft.value.splice(i,1);};
const undoExpenseDraft=()=>{const x=expenseRemoved.value.pop();if(x)expenseDraft.value.splice(x.index,0,x.row);};
const restoreExpenseDefaults=()=>{for(const d of defaultExpenseCategories){const row=expenseDraft.value.find(x=>x.systemKey===d.name||x.name===d.name);if(row){row.systemKey=d.name;row.keywords=[...new Set([...row.keywords.split(/[,，、\n]/),...d.keywords.split(',')].map(x=>x.trim()).filter(Boolean))].join(',');}else expenseDraft.value.push({...d,systemKey:d.name,original:''});}};
const snapshotExpenseSettings=()=>({categories:expenseCategories.value.map(x=>({...x})),rules:{...expenseRules.value},overrides:events.value.flatMap(e=>(Array.isArray(e.expenses)?e.expenses:[]).map((x,i)=>({id:e.id,i,name:x.item,amount:x.amount,before:x.categoryOverride||null})))});
const undoExpenseSettings=()=>{const snap=expenseUndo.value;if(!snap||!confirm('復原上一次分類設定？原始支出不會變更。'))return;for(const x of snap.overrides||[]){const e=events.value.find(e=>e.id===x.id);const item=e?.expenses?.[x.i];if(item&&item.item===x.name&&item.amount===x.amount&&(item.categoryOverride||null)===x.after){if(x.before)item.categoryOverride=x.before;else delete item.categoryOverride;}}expenseCategories.value=cleanExpenseCategories(snap.categories);expenseRules.value=cleanExpenseRules(snap.rules);expenseUndo.value=null;localStorage.setItem('idolExpenseUndo','null');openExpenseManager();};
const moveExpenseDraft=(i,d)=>{const a=expenseDraft.value;if(i+d<0||i+d>=a.length)return;[a[i],a[i+d]]=[a[i+d],a[i]];};
const saveExpenseManager=()=>{const rows=expenseDraft.value.map(x=>({...x,name:x.name.trim()}));if(rows.some(x=>!x.name||x.name==='未分類支出')||new Set(rows.map(x=>x.name)).size!==rows.length){alert('分類名稱不可空白、重複或使用未分類支出');return;}const snap=snapshotExpenseSettings();const map=new Map(rows.filter(x=>x.original).map(x=>[x.original,x.name]));const valid=new Set(rows.map(x=>x.name));const translate=v=>map.get(v)||(expenseCategories.value.some(x=>x.name===v)?(expenseTransfers.value[v]==='__auto__'?null:(valid.has(expenseTransfers.value[v])?expenseTransfers.value[v]:'未分類支出')):(valid.has(v)?v:'未分類支出'));for(const e of events.value)for(const x of Array.isArray(e.expenses)?e.expenses:[])if(x.categoryOverride){const v=translate(x.categoryOverride);if(v)x.categoryOverride=v;else delete x.categoryOverride;}expenseRules.value=Object.fromEntries(Object.entries(expenseRules.value).map(([k,v])=>[k,translate(v)]).filter(([,v])=>v));expenseCategories.value=cleanExpenseCategories(rows);for(const x of snap.overrides){const e=events.value.find(e=>e.id===x.id);x.after=e?.expenses?.[x.i]?.categoryOverride||null;}expenseUndo.value=snap;localStorage.setItem('idolExpenseUndo',JSON.stringify(snap));expenseOpen.value='';showExpenseManager.value=false;};
const resolveExpenseCategory=item=>{const name=String(item?.item||'').trim().toLowerCase();if(expenseLabels.value.includes(item?.categoryOverride))return item.categoryOverride;if(Object.prototype.hasOwnProperty.call(expenseRules.value,name)&&expenseLabels.value.includes(expenseRules.value[name]))return expenseRules.value[name];const exact=expenseCategories.value.filter(x=>x.name.toLowerCase()===name);if(exact.length===1)return exact[0].name;if(/機\s*[+＋加]\s*酒|機酒|機票.*住宿/.test(name)&&!expenseCategories.value.some(x=>x.keywords.split(/[,，、\n]/).some(k=>k.trim().toLowerCase()===name)))return '未分類支出';const hits=expenseCategories.value.filter(x=>x.keywords.split(/[,，、\n]/).map(k=>k.trim().toLowerCase()).filter(Boolean).some(k=>/^[a-z]+$/.test(k)?name.split(/[^a-z]+/).includes(k):name.includes(k)));return hits.length===1?hits[0].name:'未分類支出';};
const cleanExpenseRules=raw=>Object.fromEntries(Object.entries(raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{}).filter(([k,v])=>k&&expenseLabels.value.includes(v)));
const expenseRules=ref(cleanExpenseRules(readFormalSetting('idolExpenseRules',{})));
watch([expenseCategories,expenseRules],()=>syncToCloud(),{deep:true});
watch(expenseRules,v=>localStorage.setItem('idolExpenseRules',JSON.stringify(v)),{deep:true});
const expenseOpen=ref('');
const expenseEdit=ref(null);
const saveExpenseEdit=()=>{const x=expenseEdit.value;if(!x)return;const d=x.detail;if(x.label==='__auto__'){if(x.scope==='all'&&d.name){resetExpenseCategory(d);for(const e of events.value)for(const item of Array.isArray(e.expenses)?e.expenses:[])if(String(item.item||'').trim().toLowerCase()===d.name.toLowerCase())delete item.categoryOverride;}else{const item=d.event.expenses[d.index];if(item)delete item.categoryOverride;}}else changeExpenseCategory(d,x.label,x.scope==='all');expenseEdit.value=null;};

const expenseCategoryStats=computed(()=>{
const totals=expenseLabels.value.map(label=>({label,amount:0,count:0,details:[]}));
for(const e of events.value){if(selectedYear.value!=='ALL'&&!String(e.date||'').startsWith(selectedYear.value))continue;const seen=new Set();for(const [index,item] of (Array.isArray(e.expenses)?e.expenses:[]).entries()){const n=Number(item?.amount);if(!Number.isFinite(n)||!n)continue;const name=String(item?.item||'').trim();const key=name.toLowerCase();const i=expenseLabels.value.indexOf(resolveExpenseCategory(item));totals[i].amount+=n;totals[i].details.push({event:e,index,name,amount:n,category:expenseLabels.value[i]});seen.add(i);}for(const i of seen)totals[i].count++;}
return totals;
});
const changeExpenseCategory=(detail,label,remember)=>{if(!expenseLabels.value.includes(label))return;const item=detail.event.expenses[detail.index];if(!item)return;if(remember&&detail.name){expenseRules.value={...expenseRules.value,[detail.name.toLowerCase()]:label};for(const e of events.value)for(const x of Array.isArray(e.expenses)?e.expenses:[])if(String(x.item||'').trim().toLowerCase()===detail.name.toLowerCase())delete x.categoryOverride;}else item.categoryOverride=label;};
const resetExpenseCategory=detail=>{const item=detail.event.expenses[detail.index];if(item)delete item.categoryOverride;const next={...expenseRules.value};delete next[detail.name.toLowerCase()];expenseRules.value=next;};
const expenseBarBase=computed(()=>Math.max(1,...expenseCategoryStats.value.map(x=>x.amount),expenseCategoryStats.value.reduce((s,x)=>s+Math.max(0,x.amount),0)));
 


                const statsData = computed(() => {
                    let targetEvents = events.value;
      
                    if (selectedYear.value !== 'ALL') {
                        targetEvents = events.value.filter(e => e.date.match(new RegExp(`^${selectedYear.value}`)));
                    }
                    const count = targetEvents.length;
          
                    const totalSpent = targetEvents.reduce((acc, curr) => acc + calculateTotal(curr.expenses), 0);
                    
                    const artistMap = {};
                
                    targetEvents.forEach(e => {
                        const names = normalizedArtists(e);
                        const color = getEventColor(e);
                        (names.length ? names : ['其他']).forEach(name => {
                            if (!artistMap[name]) artistMap[name] = { count: 0, color };
                            artistMap[name].count++;
                        });
                    });
                    const sortedArtists = Object.keys(artistMap).map(key => ({ name: key, ...artistMap[key] })).sort((a, b) => b.count - a.count).slice(0, 3);
                    const maxArtistCount = sortedArtists.length > 0 ? sortedArtists[0].count : 1;
                    const locationMap = {};
                    targetEvents.forEach(e => {
                        const name = e.location || '未知地點';
                        if (!locationMap[name]) locationMap[name] = { count: 0 };
                        locationMap[name].count++;
                    });
                    const sortedLocations = Object.keys(locationMap).map(key => ({ name: key, ...locationMap[key] })).sort((a, b) => b.count - a.count).slice(0, 3);
                    const m=new Map();
                    targetEvents.forEach(e=>{
                        if(!['concert','festival','fanmeeting','birthday'].includes(categoryFor(e)))return;
                        const key=seriesStatsKey(e);
                        if(!m.has(key))m.set(key,{title:confirmedSeries.value[activityKey(e)]&&categoryFor(e)!=='festival'?seriesBase(e.title):String(e.title||'').trim(),artist:categoryFor(e)==='festival'?'':e.artist||'其他',count:0});
                        m.get(key).count++;
                    });
                    const series=[...m.values()].filter(item=>item.count>1).sort((a,b)=>b.count-a.count);
                    return { 
                        count, 
                        totalSpent, 
                        topArtists: sortedArtists, 
                        maxArtistCount, 
                        series,
                        topLocations: sortedLocations, 
                    };
                });

// City labels also recognize known venues and saved map coordinates, not only city words in the venue name.
const recapVenueCity = (event) => {
  const place = String(event.location || '').toLowerCase().replace(/\s+/g,'');
  const venues = [
    ['首爾','kspodome','olympicgymnasticsarena','olympicpark','olympichall','jamsilstadium','jamsilindoorstadium','jamsilarena','gocheokskydome','gocheokdome','高尺天空巨蛋','蠶室','蚕室','잠실','고척','올림픽공원','올림픽체조경기장','체조경기장','ks포돔'],
    ['台北','台北大巨蛋','臺北大巨蛋','taipeidome','台北小巨蛋','臺北小巨蛋','taipeiarena'],
    ['高雄','高雄巨蛋','高雄流行音樂中心','高流','世運主場館','kaohsiungarena'],
    ['桃園','桃園巨蛋','桃園體育館'],
    ['台中','台中洲際','臺中洲際','台中巨蛋','臺中巨蛋'],
    ['新北','新莊體育館','新北市工商展覽中心']
  ];
  for (const [city,...names] of venues) if(names.some(name=>place.includes(name.toLowerCase()))) return city;
  return '';
};
const recapCities = computed(() => {
  const rows = events.value.filter(e => selectedYear.value === 'ALL' || String(e.date || '').startsWith(String(selectedYear.value)));
  const recognized = new Set();
  const names = [...Object.keys(recapCityAliases), ...Object.keys(recapCityCoordinates)].sort((a,b)=>b.length-a.length);
  for (const event of rows) {
    const location = String(event.location || '').trim();
    // First use explicit city names, including multilingual aliases and full addresses.
    const match = names.find(name => location.toLowerCase().includes(name.toLowerCase()));
    let city = match ? recapNormalizeCity(match) : '';
    if (!city) city = recapVenueCity(event);
    // Event map coordinates also identify cities when a venue name does not include one.
    if (!city && event.lat != null && event.lng != null && String(event.lat).trim() !== '' && String(event.lng).trim() !== '') {
      const lat = Number(event.lat), lng = Number(event.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 && (lat !== 0 || lng !== 0)) {
        let nearest = '', nearestKm = Infinity;
        for (const [name, coords] of Object.entries(recapCityCoordinates)) {
          const km = calculateKm(lat,lng,coords[0],coords[1]);
          if (km < nearestKm) { nearest = name; nearestKm = km; }
        }
        // Limit approximation to nearby known cities; don't assign remote events to an unrelated city.
        if (nearestKm <= 55) city = nearest;
      }
    }
    if (city) recognized.add(city);
  }
  return [...recognized];
});
const recapHomeCity = ref(localStorage.getItem('idolRecapHomeCity') || '');
watch(recapHomeCity, city => localStorage.setItem('idolRecapHomeCity', city));
const recapCityCoordinates = window.IdolPlannerRecap.cityCoordinates;
const recapCityAliases = window.IdolPlannerRecap.cityAliases;
const recapKnownCities = Object.keys(recapCityCoordinates);
const recapNormalizeCity = input => { const value=String(input||'').trim(); if(!value) return ''; const alias=Object.keys(recapCityAliases).find(k=>k.toLowerCase()===value.toLowerCase()); const normalized=alias?recapCityAliases[alias]:value.replace(/臺/g,'台'); return Object.keys(recapCityCoordinates).find(k=>k.toLowerCase()===normalized.toLowerCase()) || ''; };
const recapHomePoint=ref(readFormalSetting('idolRecapHomePoint',null));
const recapHomeDraft=ref(recapHomeCity.value),homeGeoResults=ref([]),homeGeoBusy=ref(false),homeGeoMessage=ref('');
const recapHomeCoords=computed(()=>recapHomePoint.value?.location===recapHomeCity.value&&validVenueCoords(recapHomePoint.value)?[Number(recapHomePoint.value.lat),Number(recapHomePoint.value.lng)]:recapCityCoordinates[recapNormalizeCity(recapHomeCity.value)]);
let homeGeoSeq=0;
const clearHomeSearch=()=>{homeGeoSeq++;homeGeoResults.value=[];homeGeoBusy.value=false;homeGeoMessage.value='';};
const searchHomeCity=async()=>{const q=recapHomeDraft.value.trim();clearHomeSearch();if(!q)return;const seq=homeGeoSeq,key=recapNormalizeCity(q);if(key)homeGeoResults.value=[{location:key,lat:recapCityCoordinates[key][0],lng:recapCityCoordinates[key][1]}];homeGeoBusy.value=true;try{if(Date.now()-lastGeoAt<1100)throw Error('請稍後再搜尋');lastGeoAt=Date.now();const res=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&addressdetails=1&featureType=settlement&accept-language=zh-TW,zh-Hant,en&q='+encodeURIComponent(q));if(!res.ok)throw Error('搜尋服務暫時無法使用');const rows=(await res.json()).filter(x=>['city','town','municipality','village','county','administrative'].includes(x.addresstype||x.type)).map(x=>({location:String(x.display_name||q),lat:Number(x.lat),lng:Number(x.lon),countryCode:x.address?.country_code,name:x.name||'',names:Object.values(x.namedetails||{})})).filter(validVenueCoords);if(seq!==homeGeoSeq)return;homeGeoResults.value=[...new Map([...homeGeoResults.value,...rows].map(x=>[x.location,x])).values()].slice(0,5);homeGeoMessage.value=homeGeoResults.value.length?'請確認出發城市':'找不到城市，請加上國家名稱';}catch(e){if(seq===homeGeoSeq)homeGeoMessage.value=homeGeoResults.value.length?'可選擇內建城市':e.message;}finally{if(seq===homeGeoSeq)homeGeoBusy.value=false;}};
const saveHomePoint=g=>{if(g&&!validVenueCoords(g))return;const name=g?String(g.location):'',point=g?{location:name,lat:Number(g.lat),lng:Number(g.lng)}:null;const old=localStorage.getItem('idolRecapHomeCity'),oldPoint=localStorage.getItem('idolRecapHomePoint');try{localStorage.setItem('idolRecapHomeCity',name);localStorage.setItem('idolRecapHomePoint',JSON.stringify(point));}catch(e){try{old===null?localStorage.removeItem('idolRecapHomeCity'):localStorage.setItem('idolRecapHomeCity',old);oldPoint===null?localStorage.removeItem('idolRecapHomePoint'):localStorage.setItem('idolRecapHomePoint',oldPoint);}catch{}return alert('儲存失敗，未套用設定');}recapHomeCity.value=name;recapHomePoint.value=point;recapHomeDraft.value=name;clearHomeSearch();clearGeo();};
// Compare actual saved event coordinates first; the city list is only a fallback for older events.
const recapFarthestCity = computed(() => {
  const home = recapHomeCoords.value;
  if (!home) return null;
  const rows = events.value.filter(e => selectedYear.value === 'ALL' || String(e.date || '').startsWith(String(selectedYear.value)));
  const cityNames = [...Object.keys(recapCityAliases), ...Object.keys(recapCityCoordinates)].sort((a,b) => b.length-a.length);
  let best = null;
  for (const event of rows) {
    const raw = String(event.location || '');
    const matchedName = cityNames.find(name => raw.toLowerCase().includes(name.toLowerCase()));
    const namedCity = matchedName ? recapNormalizeCity(matchedName) : recapVenueCity(event);
    let coords = null, city = '';
    const latRaw = event.lat, lngRaw = event.lng;
    if (latRaw != null && lngRaw != null && String(latRaw).trim() !== '' && String(lngRaw).trim() !== '') {
      const lat = Number(latRaw), lng = Number(lngRaw);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0)) {
        coords = [lat,lng];
        // Only label a coordinate with a known city if it is geographically nearby.
        if (namedCity && recapCityCoordinates[namedCity] && calculateKm(lat,lng,...recapCityCoordinates[namedCity]) <= 80) city = namedCity;
        if (!city) {
          let nearest = '', nearestKm = Infinity;
          for (const [name, center] of Object.entries(recapCityCoordinates)) {
            const km = calculateKm(lat,lng,center[0],center[1]);
            if (km < nearestKm) { nearest = name; nearestKm = km; }
          }
          if (nearestKm <= 55) city = nearest;
        }
        if (!city) city = raw.trim() || '座標位置';
      }
    }
    if (!coords && namedCity && recapCityCoordinates[namedCity]) {
      coords = recapCityCoordinates[namedCity];
      city = namedCity;
    }
    if (!coords) continue;
    const km = Math.round(calculateKm(home[0],home[1],coords[0],coords[1]));
    if (!best || km > best.km) best = {city,km};
  }
  return best;
});
const recapTopVenue = computed(() => { const counts = new Map(); events.value.filter(e => selectedYear.value === 'ALL' || String(e.date || '').startsWith(String(selectedYear.value))).forEach(e => { const raw=String(e.location || '').trim(); if (!raw) return; const normalized=raw.replace(/臺/g,'台').replace(/\s+/g,' ').trim(); const isKspo=/^(?:올림픽체조경기장|KSPO\s*DOME)$/i.test(normalized); const isLinkou=/^(?:體大林口綜合體育館|國立體育大學綜合體育館|林口體育館)$/i.test(normalized); const isHandball=/^(?:올림픽핸드볼경기장|SK올림픽핸드볼경기장|티켓링크 라이브 아레나|ticketLINK Live Arena)$/i.test(normalized); const isInspire=/^(?:INSPIRE ARENA|NAVER ARENA|NAVER ARENA at INSPIRE|인스파이어 아레나|네이버 아레나)$/i.test(normalized); const key=isKspo?'KSPO DOME':isLinkou?'林口體育館':isHandball?'ticketLINK Live Arena':isInspire?'INSPIRE ARENA':normalized; const entry=counts.get(key) || {name:key,count:0}; entry.count++; counts.set(key,entry); }); return [...counts.values()].sort((a,b)=>b.count-a.count || a.name.localeCompare(b.name,'zh-Hant'))[0] || null; });
const recapMonthOpen=ref(0);
const recapMonthDetails=computed(()=>Array.from({length:12},(_,i)=>{const rows=events.value.filter(e=>(selectedYear.value==='ALL'||String(e.date||'').startsWith(String(selectedYear.value)))&&Number(String(e.date||'').slice(5,7))===i+1).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));return {month:i+1,count:rows.length,amount:rows.reduce((sum,e)=>sum+calculateTotal(e.expenses),0),events:rows};}));
watch(selectedYear,()=>{recapMonthOpen.value=0;});
const recapMonths = computed(() => { const months = Array(12).fill(0); events.value.filter(e => selectedYear.value === 'ALL' || String(e.date || '').startsWith(String(selectedYear.value))).forEach(e => { const m = Number(String(e.date || '').slice(5,7)); if(m>=1 && m<=12) months[m-1]++; }); return months; });
const recapMonthMax = computed(() => Math.max(1,...recapMonths.value));
const recapPalette = computed(() => { const year=String(selectedYear.value); return year==='2024' ? {background:'#FFBE98',ink:'#563A3C'} : year==='2025' ? {background:'#A47864',ink:'#FFF8F0'} : year==='2026' ? {background:'#F5F3F0',ink:'#383437'} : year==='2023' ? {background:'#BB2649',ink:'#FFFFFF'} : year==='2022' ? {background:'#6667AB',ink:'#FFFFFF'} : year==='2021' ? {background:'#939597',ink:'#242424'} : year==='2020' ? {background:'#0F4C81',ink:'#FFFFFF'} : year==='2019' ? {background:'#FF6F61',ink:'#342C2D'} : year==='2018' ? {background:'#5F4B8B',ink:'#FFFFFF'} : year==='2017' ? {background:'#88B04B',ink:'#342C2D'} : year==='2016' ? {background:'#F7CAC9',ink:'#342C2D'} : year==='2015' ? {background:'#955251',ink:'#FFFFFF'} : year==='2014' ? {background:'#B163A3',ink:'#FFFFFF'} : year==='2013' ? {background:'#009B77',ink:'#FFFFFF'} : year==='2012' ? {background:'#DD4124',ink:'#FFFFFF'} : year==='2011' ? {background:'#D65076',ink:'#FFFFFF'} : year==='2010' ? {background:'#45B8AC',ink:'#342C2D'} : year==='2009' ? {background:'#F0C05A',ink:'#342C2D'} : year==='2008' ? {background:'#5A5B9F',ink:'#FFFFFF'} : year==='2007' ? {background:'#9B1B30',ink:'#FFFFFF'} : year==='2006' ? {background:'#DECDBE',ink:'#342C2D'} : year==='2005' ? {background:'#53B0AE',ink:'#342C2D'} : year==='2004' ? {background:'#E2583E',ink:'#FFFFFF'} : year==='2003' ? {background:'#7BC4C4',ink:'#342C2D'} : year==='2002' ? {background:'#BF1932',ink:'#FFFFFF'} : year==='2001' ? {background:'#C74375',ink:'#FFFFFF'} : year==='2000' ? {background:'#98B2D1',ink:'#342C2D'} : {background:'#F1E8E7',ink:'#40323A'}; });

const emotionalSummary = computed(() => {
    const { count, totalSpent, topArtists } = statsData.value;
    if (count === 0) return "準備好開啟新的追星旅程了嗎？🌟";

    let mainArtist = topArtists.length > 0 ? topArtists[0].name : "他們"; 
    let category = 'balanced';

    if (count >= 15 || totalSpent >= 100000) category = 'legend';     
    else if (count >= 8 || totalSpent >= 50000) category = 'active';  
    else if (count >= 3) category = 'balanced'; 
    else category = 'beginner'; 

    const pools = {
        legend: [
            `哇！這一年你為了見 ${mainArtist} 真的拚盡全力，熱情值已超越大氣層！🚀`,
            `這一年跑了好多場館，每一趟都有值得記住的故事。🏆`,
            `這一年行程滿滿，也收集了好多開心又難忘的瞬間。✨`,
            `這一年見到 ${mainArtist} 的次數多到讓人羨慕！每次現場都是新的心動。😂`,
            `這就是「用愛發電」吧！⚡️ 每一次到現場見 ${mainArtist}，都值得好好珍藏。`,
            `回頭看看這一年的票根，每一張都藏著當時的期待和感動。❤️`,
            `這一年行程滿檔，追星熱情也滿格！記得在精彩之餘好好休息。💎`,
            `這一年你不是在看演唱會，就是在看演唱會的路上，每一場都留下了不同的回憶！🎤`,
            `為了喜歡的人跨越城市與距離，每段旅程都留下了閃閃發光的足跡。🌍`,
            `對 ${mainArtist} 的喜歡，成了這一年最耀眼的篇章之一。✨`
        ],
        active: [
            `錢錢變成了門票與回憶！💸 快樂值得珍惜，預算也要好好顧。`,
            `把時間留給喜歡的事，真的很幸福！📈 也別忘了照顧好自己的生活。`,
            `雖然花了不少錢，但和 ${mainArtist} 有關的回憶也增加了好多。🥰`,
            `為了喜歡的演出努力安排時間和預算，辛苦了！💪`,
            `能安排時間去見想見的人，是很幸福的事。💰 也記得量力而為喔！`,
            `這些是為 ${mainArtist} 留下的快樂紀錄，回味之餘也別忘了照顧荷包。🍚`,
            `這一年有好多次見到 ${mainArtist} 的機會，每次都讓人期待。💘`,
            `每一次到現場的你，都帶著最燦爛的笑容，那是追星最美的模樣。🌟`,
            `你的應援聲早已刻在場館的空氣中，每一次的加油聲，都是送給 ${mainArtist} 的心意。🔥`,
            `因為有喜歡的事，平凡的日子也多了好多值得期待的時刻。🌈`
        ],
        balanced: [
            `見面不在多，每一次見到 ${mainArtist}，都是值得好好收藏的回憶。✨`,
            `剛剛好的距離，剛剛好的愛，這一年很完美！🌸 照自己的步調喜歡著，就很美好。`,
            `生活與追星的完美平衡，你是時間管理大師！⏰ 成功找到了屬於你的應援節奏。`,
            `喜歡一個人不一定要轟轟烈烈，細水長流也很動人。💌`,
            `每一次見面，都為這一年增添了閃亮的色彩 🎨 創造了專屬你的浪漫篇章。`,
            `謝謝 ${mainArtist}，讓平凡的日子多了一些期待和好心情。💡`,
            `忙碌的生活裡，還能留一點時間給喜歡的事，真的很好。🍀`,
            `那場演唱會的燈海，也有你的一份光亮，這份參與感將陪伴你很久很久。🌌`,
            `雖然不是常常見面，但每次走進會場，還是會忍不住期待。💓`,
            `等待下一次見面的日子，也有好多值得期待的小事。📖`
        ],
        beginner: [
            `好的開始是成功的一半，期待明年與 ${mainArtist} 有更多的相遇！🌱`,
            `那一天的回憶，足夠溫暖整個寒冬 ❄️ 將感動化為力量繼續前進。`,
            `雖然見面的次數不多，但喜歡的心情一直都在。💖`,
            `把那一天的感動好好收藏，這是只有你最清楚的珍貴回憶。🗝️`,
            `有時候，只要一場演出，就能開心好久。🥰`,
            `第一張門票、第一次進場，都是很值得記住的開始。🎫`,
            `即使只去了幾場，現場的燈光與歡呼也足以回味很久。✨`,
            `慢慢期待下一次見面吧！在那之前，也要好好過生活。🚀`,
            `追星沒有一定的步調，照自己的方式喜歡就很好。💓`,
            `那天在人群裡望向舞台的心情，或許正是你下一次出發的理由。🎤`
        ]
    };

    // 使用 Math.random() 達成完全隨機
    const selectedPool = pools[category];
    return selectedPool[Math.floor(Math.random() * selectedPool.length)];
});


const idolNagging = computed(() => {
    const { totalSpent, topArtists } = statsData.value;
    const name = topArtists.length > 0 ? topArtists[0].name : '偶像';
    
    const pools = {
        zero: [
            `最近還沒有新紀錄呢！下一次與 ${name} 的回憶會是什麼？🥺`,
            `在忙嗎？好久沒看到你記錄跟 ${name} 的回憶了 📝`,
            `空空的儀表板在等著你填滿與 ${name} 的點滴喔 ✨`,
            `儲存回憶不嫌多，快來記下你對 ${name} 的心動瞬間吧！`,
            `是不是忘了更新？${name} 的愛意還在等待被記錄呢 💖`
        ],
        low: [ // 1 ~ 1000
            `有乖乖吃飯嗎？${name} 不希望你餓肚子喔 🍱`,
            `支持不用比多寡，能讓自己開心就很棒了！🍀`,
            `細水長流的愛最動人，謝謝你陪伴 ${name}。`,
            `這點投資買到了無價的快樂，超划算！📈`,
            `喜歡 ${name} 的方式有很多種，照自己的步調就好。💗`
        ],
        mid: [ // 1001 ~ 10000
            `生活和追星都照顧得到，這份節奏很不錯！💪`,
            `謝謝你的支持！每一分錢都變成了與 ${name} 的美好回憶。`,
            `一想到下次能見到 ${name}，心情是不是就亮起來了？✨`,
            `花出去的是費用，留下的是與 ${name} 有關的珍貴回憶。`,
            `為了見面努力安排生活的你，也值得好好被自己肯定！✨`
        ],
        tier30k: [ // ~ 30000
            `哇... 你的錢包還好嗎？${name} 有點擔心你吃土耶 😰`,
            `熱情滿分！但也記得留點預算給自己的生活喔。🛍️`,
            `感覺你這一年過得很充實呢，充滿了 ${name} 的色彩！`,
            `這筆支出叫做「精神糧食費」，對 ${name} 的愛是無上限的！`,
            `每一次見面都是奇蹟，謝謝你跨越距離來到 ${name} 身邊。`
        ],
        tier50k: [ // ~ 50000
            `天啊！你對 ${name} 的愛已經快溢出來了！😭❤️`,
            `理性消費喔！${name} 希望我們能長長久久地見面 🤝`,
            `你就是 ${name} 的最強後援！這份熱情誰也比不上 🔥`,
            `存錢是為了更好的相遇，你做到了！💰`,
            `為 ${name} 留下了好多回憶，也記得把照顧自己排進行程！`
        ],
        tier100k: [ // ~ 100000
            `這數字... 感覺你可以直接去應徵 ${name} 的經紀人了 😂`,
            `錢錢沒有不見，只是變成了 ${name} 閃耀的舞台！`,
            `你對 ${name} 的投資已經達到大師等級，太強了 🏆`,
            `這就是用愛發電嗎？${name} 接收到滿滿的能量了！⚡️`,
            `你的支持是 ${name} 前進的動力，但記得對自己好一點喔。`
        ],
        tier300k: [ // ~ 300000
            `你對 ${name} 的愛已經超越大氣層了！🚀`,
            `這是要把整座舞台買下來送給 ${name} 嗎？💎`,
            `這份熱情真的很驚人！每一場都記得留下屬於自己的故事。🥰`,
            `這數字簡直是藝術！感謝你為 ${name} 創造的每個奇蹟。`,
            `你是 ${name} 宇宙中的超級星探，眼光真的太好了！`
        ],
        tier500k: [ // ~ 500000
            `你是不是把 ${name} 的周邊都包圓了？財力驚人！💸`,
            `追星預算來到驚人等級！希望每次出發都讓你覺得值得。🙇‍♂️`,
            `這份熱愛足以寫進你的追星年鑑，記得收藏每個珍貴瞬間。`,
            `為了見 ${name} 走過的里程，大概可以繞地球三圈了 🌍`,
            `你對 ${name} 的支持已經是信仰等級了，向你致敬！`
        ],
        tier900k: [ // ~ 900000
            `你是 ${name} 公司的隱形股東吧！請受我一拜 🙇‍♂️`,
            `這數字已經是傳說等級了！記得量力而為，也要照顧自己。👑`,
            `如果能召喚下一場演唱會就好了！（開玩笑的）🧙‍♂️`,
            `你的應援已經變成了一種傳奇，大家都認識你了！`,
            `喜歡 ${name} 的每一步都值得被記錄，也別忘了好好過生活。`
        ],
        legend: [ // 1000000+
            `百萬級應援！你就是 ${name} 的守護神 👼`,
            `這數字已經無法用言語形容了... 這是絕對的真愛！❤️`,
            `恭喜達成「追星天花板」成就！${name} 為你鼓掌 👏`,
            `你是 ${name} 生命中最燦爛的極光，照亮了所有黑暗 🌌`,
            `傳說中的全勤加神級贊助，你就是追星界的王者！🤴`
        ]
    };

    let selectedPool;
    if (totalSpent === 0) selectedPool = pools.zero;
    else if (totalSpent <= 1000) selectedPool = pools.low;
    else if (totalSpent <= 10000) selectedPool = pools.mid;
    else if (totalSpent <= 30000) selectedPool = pools.tier30k;
    else if (totalSpent <= 50000) selectedPool = pools.tier50k;
    else if (totalSpent <= 100000) selectedPool = pools.tier100k;
    else if (totalSpent <= 300000) selectedPool = pools.tier300k;
    else if (totalSpent <= 500000) selectedPool = pools.tier500k;
    else if (totalSpent <= 900000) selectedPool = pools.tier900k;
    else selectedPool = pools.legend;

    return selectedPool[Math.floor(Math.random() * selectedPool.length)];
});

                const mappedEventsCount = computed(() => events.value.filter(e => e.lat && e.lng).length);
                const missingCoordsCount = computed(() => mapFilteredEvents.value.filter(e=>!validVenueCoords(e)).length);
                const { calculateTotal, getTicketPrice } = window.IdolPlannerEvents;
                const addExpenseItem = (n) => form.value.expenses.push({ item: n, amount: '' });
                const removeExpenseItem = (i) => form.value.expenses.splice(i, 1);
                const addChecklistItem = () => form.value.checklist.push({ text: '', checked: false });
                const removeChecklistItem = (i) => form.value.checklist.splice(i, 1);
                const defaultChecklistItems=['門票/證件','手燈+電池','行動電源','望遠鏡','水/喉糖'];
const cleanChecklistItems=raw=>[...new Set((Array.isArray(raw)?raw:defaultChecklistItems).filter(x=>typeof x==='string').map(x=>x.trim()).filter(Boolean))];
const commonChecklist=ref(cleanChecklistItems(readFormalSetting('idolCommonChecklist',null)));
watch(commonChecklist,v=>{localStorage.setItem('idolCommonChecklist',JSON.stringify(v));syncToCloud();},{deep:true});
const showChecklistSettings=ref(false),checklistDraft=ref([]);
const openChecklistSettings=()=>{checklistDraft.value=[...commonChecklist.value];showChecklistSettings.value=true;};
const saveChecklistSettings=()=>{commonChecklist.value=cleanChecklistItems(checklistDraft.value);showChecklistSettings.value=false;};
const restoreChecklistDefaults=()=>{checklistDraft.value=cleanChecklistItems([...checklistDraft.value,...defaultChecklistItems]);};
const addDefaultChecklist=()=>{const seen=new Set(form.value.checklist.map(x=>String(x.text||'').trim().toLowerCase()));for(const t of commonChecklist.value){if(!seen.has(t.toLowerCase())){form.value.checklist.push({text:t,checked:false});seen.add(t.toLowerCase());}}};

                const toggleExpand = (id) => expandedEventId.value = (expandedEventId.value === id) ? null : id;
                const setTheme = (c) => {
                    themeColor.value = c;
                    localStorage.setItem('idolTheme', c);
                }
                const updateCustomTheme = (e) => setTheme(e.target.value);
                const openModal = () => {
                    isEditing.value = false;
                    artistDraft.value='';lookupExpanded.value=false;lookupMessage.value='';lookupDraft.value={date:'',time:'',location:'',coverUrl:''};
                    form.value = { ...defaultForm, artists:[], date: new Date().toLocaleDateString('sv-SE'), color: themeColor.value, expenses: [{item:'門票', amount:''}], checklist:[], memo:'', useUrl: false };
                    formActivityCategory.value='unknown';
                    formCustomCategory.value='';
                    formCategoryTouched.value=false;
                    searchError.value = '';
                    showModal.value = true;
                };

const previewEvent=ref(null),previewPrivacy=ref(true);
const previewSheetMode=ref('default');
const previewSheetExpanded=ref(false);
const previewSheetDragStart=ref(null);
const previewSheetDragDelta=ref(0);
const openEventPreview=(evt,options={})=>{
 if(!evt)return;
 previewPrivacy.value=activeTab.value==='stats'?isStatsPrivacy.value:true;
 previewSheetMode.value=options.sheet?'sheet':'default';
 previewSheetExpanded.value=false;
 previewSheetDragStart.value=null;
 previewSheetDragDelta.value=0;
 previewEvent.value=JSON.parse(JSON.stringify(evt));
};
const closeEventPreview=()=>{previewEvent.value=null;previewSheetMode.value='default';previewSheetExpanded.value=false;previewSheetDragStart.value=null;previewSheetDragDelta.value=0;};
const previewSheetTouchStart=e=>{
 if(previewSheetMode.value!=='sheet')return;
 previewSheetDragStart.value=e.touches?.[0]?.clientY??null;
 previewSheetDragDelta.value=0;
};
const previewSheetTouchMove=e=>{
 if(previewSheetMode.value!=='sheet'||previewSheetDragStart.value==null)return;
 const y=e.touches?.[0]?.clientY??previewSheetDragStart.value;
 previewSheetDragDelta.value=y-previewSheetDragStart.value;
 if(e.cancelable)e.preventDefault();
};
const previewSheetTouchEnd=()=>{
 if(previewSheetMode.value!=='sheet'||previewSheetDragStart.value==null)return;
 const delta=previewSheetDragDelta.value;
 previewSheetDragStart.value=null;
 previewSheetDragDelta.value=0;
 if(delta<-35){previewSheetExpanded.value=true;return;}
 if(delta>35){
   if(previewSheetExpanded.value){previewSheetExpanded.value=false;return;}
   closeEventPreview();
 }
};

                const editEvent = (evt) => {
                    if(activeTab.value!=='home'){openEventPreview(evt);return;}
                    isEditing.value = true;
                    form.value = { 
                        ...defaultForm, 
                        ...JSON.parse(JSON.stringify(evt)),
                        expenses: evt.expenses || [],
                        checklist: evt.checklist || [],
                        coverUrl: evt.coverUrl || '',
                        sticker: evt.sticker || ''
                    };
                    form.value.artists=normalizedArtists(evt);artistDraft.value='';lookupExpanded.value=false;lookupMessage.value='';lookupDraft.value={date:'',time:'',location:'',coverUrl:''};
                    formActivityCategory.value=categoryFor(evt);
                    formCustomCategory.value=String(evt.customCategory||'');
                    formCategoryTouched.value=false; 
                    form.value.useUrl = (evt.coverUrl && !evt.coverUrl.startsWith('data:')) || false;
                    searchError.value = '';
                    showModal.value = true;
                };

                const closeModal = () => {cancelImageUpload();invalidateFormGeo();showModal.value = false;};
                const saveEvent = () => {if(isInitializing.value||loadError.value||backupBusy.value)return alert('資料尚未就緒，請先確認備份');
                    if(imageUploadBusy.value)return alert('請等待圖片處理完成再儲存。');
                    if(artistDraft.value.trim())addFormArtist();form.value.artists=normalizedArtists(form.value);form.value.artist=form.value.artists[0]||'';
                    if (!form.value.title || !form.value.date) return alert('請填寫活動名稱與日期 🥺');
                    if(formActivityCategory.value==='other'&&!formCustomCategory.value.trim())return alert('請填寫自訂活動類型');
                    form.value.expenses = form.value.expenses.filter(e => e.item && e.item.trim() !== '');
                    form.value.checklist = form.value.checklist.filter(c => c.text && c.text.trim() !== '');
                    if (form.value.color === themeColor.value) form.value.color = '';

                    const eventToSave = JSON.parse(JSON.stringify(form.value));
                    eventToSave.activitySources=cleanActivitySources(eventToSave.activitySources);
                    eventToSave.customCategory=formActivityCategory.value==='other'?formCustomCategory.value.trim():'';
                    const key=activityKey(eventToSave);
                    if(formCategoryTouched.value && activityTypes.some(t=>t.value===formActivityCategory.value))setActivityGroupCategory(key,formActivityCategory.value);
                    delete eventToSave.useUrl;

                    if (isEditing.value) {
                        const idx = events.value.findIndex(e => e.id === form.value.id);
                        if (idx !== -1) events.value[idx] = eventToSave;
                    } else {
                        events.value.push({ ...eventToSave, id: Date.now().toString() });
                    }
                    closeModal();
                };

                const deleteEvent = (id) => {if(isInitializing.value||loadError.value||backupBusy.value)return alert('資料尚未就緒，請先確認備份');
                    if (confirm('確定要刪除此行程嗎？此操作無法恢復。')) {
                        events.value = events.value.filter(e => e.id !== id);
                        if(expandedEventId.value === id) expandedEventId.value = null;
                    }
                };
                const toggleSettingsModal=()=>{if(!showSettingsModal.value)budgetEditYear.value=currentBudgetYear.value;showSettingsModal.value=!showSettingsModal.value;};
                
                const updateAppTitle = () => {
                    if (customTitle.value.trim() === '') {
                        customTitle.value = '追星日記 ✨';
                    }
                    localStorage.setItem('appTitle', customTitle.value);
                }
                
                const showChangelog = () => {
                    showSettingsModal.value = false;
                    showChangelogModal.value = true;
                };

                const windowVenueMatches = (input) => {
    const q = String(input || '').trim().toLocaleLowerCase();
    if (!q) return [];
    const venues = window.IDOL_VENUES || [];
    return venues.map(v => {
        const name = v.label.toLocaleLowerCase(), search = v.search.toLocaleLowerCase();
        const aliases = String(v.aliases || '').toLocaleLowerCase();
        const score = name === q || search === q ? 0 : name.startsWith(q) || search.startsWith(q) ? 1 : name.includes(q) || search.includes(q) ? 2 : aliases.includes(q) ? 3 : 99;
        return { ...v, score };
    }).filter(v => v.score < 99).sort((a,b) => a.score-b.score || a.label.localeCompare(b.label,'zh-Hant')).slice(0,5);
};
let formGeoSeq=0;
const invalidateFormGeo=()=>{formGeoSeq++;isSearching.value=false;formGeoResults.value=[];searchError.value='';};
const onVenueInput=()=>{invalidateFormGeo();form.value.lat=null;form.value.lng=null;};
const searchCoordinates=async(suggestion=null)=>{const q=String(form.value.location||'').trim();if(!q||isSearching.value)return;const v=suggestion?.search?suggestion:(window.IDOL_VENUES||[]).find(x=>x.label===q);const countryCode=({'台灣':'tw','韓國':'kr','日本':'jp'})[v?.country];const seq=++formGeoSeq;isSearching.value=true;formGeoResults.value=[];searchError.value='定位中…';const target=form.value;const current=()=>seq===formGeoSeq&&form.value===target&&String(form.value.location||'').trim()===q;try{const rows=await lookupVenue(v?.search||q,countryCode);if(!current())return;if(suggestion&&rows.length===1&&countryCode&&rows[0].countryCode===countryCode&&[rows[0].name,...rows[0].names].some(n=>[v.search,v.label].some(s=>String(n).trim().toLowerCase()===String(s).trim().toLowerCase()))){selectFormGeo(rows[0]);return;}formGeoResults.value=rows;searchError.value=rows.length?'請選擇正確位置':'找不到位置，請重新搜尋';}catch(e){if(current())searchError.value=e.message;}finally{if(seq===formGeoSeq)isSearching.value=false;}};
const validVenueCoords=e=>!!e&&[e.lat,e.lng].every(v=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v)))&&Math.abs(Number(e.lat))<=90&&Math.abs(Number(e.lng))<=180;
const venueName=e=>String(e?.location||'').trim();
const venueKey=e=>JSON.stringify([venueName(e).toLowerCase(),validVenueCoords(e)?Number(e.lat).toFixed(4):null,validVenueCoords(e)?Number(e.lng).toFixed(4):null]);
const cleanFavoriteVenues=raw=>[...new Map((Array.isArray(raw)?raw:[]).filter(g=>venueName(g)&&validVenueCoords(g)).map(g=>({location:venueName(g),lat:Number(g.lat),lng:Number(g.lng)})).map(g=>[venueKey(g),g])).values()];
const favoriteVenues=ref(cleanFavoriteVenues(readFormalSetting('idolFavoriteVenues',[])));
watch(favoriteVenues,v=>{localStorage.setItem('idolFavoriteVenues',JSON.stringify(v));syncToCloud();},{deep:true});
const venueEdit=ref(null),geoResults=ref([]),geoBusy=ref(false),geoMessage=ref(''),formGeoResults=ref([]);
let geoSeq=0,lastGeoAt=0;
const clearGeo=()=>{geoSeq++;geoResults.value=[];geoBusy.value=false;geoMessage.value='';};
const lookupVenue=async(q,countryCode)=>{if(Date.now()-lastGeoAt<1100)throw Error('請稍後再搜尋');lastGeoAt=Date.now();const res=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&addressdetails=1&namedetails=1&accept-language=zh-TW,zh-Hant,ja,ko,en&'+(countryCode?'countrycodes='+countryCode+'&':'')+'q='+encodeURIComponent(q));if(!res.ok)throw Error('搜尋服務暫時無法使用');return (await res.json()).map(x=>({location:String(x.display_name||q),lat:Number(x.lat),lng:Number(x.lon),countryCode:String(x.address?.country_code||'').toLowerCase(),name:String(x.name||''),names:Object.values(x.namedetails||{}).filter(n=>typeof n==='string')})).filter(validVenueCoords);};
const openVenueEdit=g=>{clearGeo();venueEdit.value={key:g?venueKey(g):null,location:g?.location||'',lat:g?.lat??'',lng:g?.lng??''};};
const searchVenueGeo=async()=>{const q=String(venueEdit.value?.location||'').trim();if(!q)return;clearGeo();const seq=geoSeq;geoBusy.value=true;try{const rows=await lookupVenue(q);if(seq!==geoSeq)return;geoResults.value=rows;geoMessage.value=rows.length?'請選擇正確位置':'找不到位置';}catch(e){if(seq===geoSeq)geoMessage.value=e.message;}finally{if(seq===geoSeq)geoBusy.value=false;}};
const selectVenueGeo=g=>{if(!venueEdit.value)return;venueEdit.value.lat=g.lat;venueEdit.value.lng=g.lng;clearGeo();};
const saveVenueEdit=()=>{if(backupBusy.value)return alert('資料還原進行中');const d=venueEdit.value;if(!d||!venueName(d)||!validVenueCoords(d))return alert('請確認名稱及有效座標');const v={location:venueName(d),lat:Number(d.lat),lng:Number(d.lng)};const rows=d.key?events.value.filter(e=>venueKey(e)===d.key):[];if(rows.length&&!confirm('同步更新此場館所有年度的 '+rows.length+' 筆行程？'))return;const next=events.value.map(e=>d.key&&venueKey(e)===d.key?{...e,...v}:e);const fav=cleanFavoriteVenues(d.key?favoriteVenues.value.map(g=>venueKey(g)===d.key?v:g):[...favoriteVenues.value,v]);if(persistVenueChanges(next,fav)){venueEdit.value=null;clearGeo();}};
const selectFormGeo=g=>{if(!validVenueCoords(g))return;form.value.lat=g.lat;form.value.lng=g.lng;formGeoResults.value=[];searchError.value='定位成功！請確認地點';};
const geoMode=ref('home');const clearHomeDraft=()=>{recapHomeDraft.value='';clearHomeSearch();clearGeo();};const clearHomePoint=()=>saveHomePoint(null);const traditionalGeoName=value=>{const str=String(value||'');return window.OpenCC?.Converter?window.OpenCC.Converter({from:'cn',to:'tw'})(str):str;};
const citySearchKey=v=>traditionalGeoName(v).replace(/臺/g,'台').replace(/[市縣]$/,'').trim().toLowerCase();
const knownCityResult=q=>{const key=recapNormalizeCity(q)||Object.keys(recapCityCoordinates).find(k=>citySearchKey(k)===citySearchKey(q));if(!key)return null;const groups=[['臺灣','台北 新北 桃園 新竹 苗栗 台中 彰化 南投 雲林 嘉義 台南 高雄 屏東 宜蘭 花蓮 台東 基隆 澎湖 金門 連江'],['韓國','首爾 釜山 仁川 大邱'],['日本','東京 大阪 名古屋 福岡 橫濱 千葉 埼玉 札幌 神戶 京都 廣島 仙台'],['泰國','曼谷'],['英國','倫敦'],['法國','巴黎'],['美國','紐約 洛杉磯 舊金山 芝加哥'],['加拿大','多倫多 溫哥華'],['澳洲','雪梨 墨爾本'],['菲律賓','馬尼拉'],['馬來西亞','吉隆坡'],['印尼','雅加達'],['西班牙','馬德里 巴塞隆納 塞維亞 瓦倫西亞']];const country=groups.find(g=>g[1].split(' ').includes(key))?.[0];const name=country==='臺灣'?key.replace(/台/g,'臺')+('台北 新北 桃園 新竹 台中 嘉義 台南 高雄 基隆'.split(' ').includes(key)?'市':'縣'):key;return {location:[name,country].filter(Boolean).join('，'),lat:recapCityCoordinates[key][0],lng:recapCityCoordinates[key][1],countryCode:country==='臺灣'?'tw':'',rank:0};};
const cityGeoResult=x=>{const a=x.address||{},type=x.addresstype||x.type;const major=['city','town','municipality'],minor=['borough','city_district','district','county','state','province'];if(![...major,...minor,'administrative'].includes(type)||!a.country)return null;if(type==='administrative'&&!(Number(x.place_rank)>=8&&Number(x.place_rank)<=18))return null;const name=x.name||a[type]||String(x.display_name||'').split(',')[0];if(!name)return null;const parent=minor.includes(type)?a.city||a.municipality||a.county||a.state:'';return {location:[...new Set([name,parent,a.country].filter(Boolean).map(traditionalGeoName))].join('，'),lat:Number(x.lat),lng:Number(x.lon),countryCode:a.country_code,rank:major.includes(type)?1:2};};
const searchGeo=async(mode)=>{clearGeo();geoMode.value=mode;const q=String(mode==='home'?recapHomeDraft.value:venueEdit.value?.location||'').trim();if(!q){geoMessage.value='請輸入地點名稱';return;}const id=geoSeq;const home=mode==='home',known=home?knownCityResult(q):null;const includeCN=/中國|中国|\bchina\b/i.test(q)||traditionalGeoName(q)!==q&&/[\u3400-\u9fff]/.test(q);geoBusy.value=true;if(known)geoResults.value=[known];try{if(Date.now()-lastGeoAt<1100)throw Error('請稍後再搜尋');lastGeoAt=Date.now();const res=await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&accept-language=zh-TW,zh-Hant,ja,ko,en&'+(home?'limit=40&addressdetails=1&featureType=settlement&':'limit=5&')+'q='+encodeURIComponent(q));if(!res.ok)throw Error('搜尋服務暫時無法使用');const data=await res.json();if(id!==geoSeq)return;let rows=data.map(x=>home?cityGeoResult(x):({location:traditionalGeoName(x.display_name||q),lat:Number(x.lat),lng:Number(x.lon)})).filter(validVenueCoords);if(home){if(known)rows.unshift(known);if(!includeCN){const others=rows.filter(x=>x.countryCode!=='cn');if(others.length)rows=others;else rows=rows.filter(x=>x.rank===1&&citySearchKey(x.location.split('，')[0])===citySearchKey(q));}rows.sort((a,b)=>a.rank-b.rank);}geoResults.value=[...new Map(rows.reverse().map(x=>[x.location,x])).values()].reverse().slice(0,5);if(!geoResults.value.length)geoMessage.value='找不到城市，請輸入完整城市名稱或加上國家';}catch(e){if(id===geoSeq)geoMessage.value=known?'已顯示內建城市，線上搜尋暫時無法使用':'搜尋失敗，原有設定保留';}finally{if(id===geoSeq)geoBusy.value=false;}};
const chooseVenueSuggestion=v=>{invalidateFormGeo();form.value.location=v.label;form.value.lat=null;form.value.lng=null;void searchCoordinates(v);};
const showVenueList=ref(false),venueListMode=ref('visited'),venueListQuery=ref(''),mergeVenueKeys=ref([]),mergeTargetKey=ref('');
const allVenueGroups=computed(()=>{const groups=new Map();for(const e of events.value){if(!venueName(e))continue;const key=venueKey(e);if(!groups.has(key))groups.set(key,{key,location:venueName(e),lat:e.lat,lng:e.lng,events:[]});groups.get(key).events.push(e);}return [...groups.values()];});
const visibleVenueGroups=computed(()=>{const rows=venueListMode.value==='favorites'?favoriteVenues.value.map(g=>({...g,key:venueKey(g),events:allVenueGroups.value.find(x=>x.key===venueKey(g))?.events||[]})):venueListMode.value==='merge'?allVenueGroups.value:allVenueGroups.value.map(g=>({...g,events:g.events.filter(e=>mapFilteredEvents.value.includes(e))})).filter(g=>g.events.length);const q=venueListQuery.value.trim().toLowerCase();return rows.filter(g=>!q||g.location.toLowerCase().includes(q)).sort((a,b)=>b.events.length-a.events.length||a.location.localeCompare(b.location));});
const resetVenueSelection=()=>{mergeVenueKeys.value=[];mergeTargetKey.value='';};
watch([venueListQuery,venueListMode,showVenueList],resetVenueSelection);
watch(mergeVenueKeys,keys=>{if(!keys.includes(mergeTargetKey.value))mergeTargetKey.value='';},{deep:true});
const selectedMergeVenues=computed(()=>visibleVenueGroups.value.filter(g=>mergeVenueKeys.value.includes(g.key)));
const persistVenueChanges=(next,fav)=>{if(backupBusy.value){alert('資料還原進行中');return false;}const key=currentUser.value?'idolEvents':'idolGuestEvents',old=localStorage.getItem(key),oldFav=localStorage.getItem('idolFavoriteVenues');try{localStorage.setItem(key,JSON.stringify(next));localStorage.setItem('idolFavoriteVenues',JSON.stringify(fav));}catch(err){try{old===null?localStorage.removeItem(key):localStorage.setItem(key,old);oldFav===null?localStorage.removeItem('idolFavoriteVenues'):localStorage.setItem('idolFavoriteVenues',oldFav);}catch(e){}alert('儲存失敗，未套用變更');return false;}events.value=next;favoriteVenues.value=fav;if(activeTab.value==='map')nextTick(()=>initMap(true));return true;};
const venueMergeUndo=ref(null);
const venueSnapshot=e=>({id:e.id,location:e.location,lat:e.lat,lng:e.lng});
const mergeSelectedVenues=()=>{const groups=selectedMergeVenues.value,target=groups.find(g=>g.key===mergeTargetKey.value);if(groups.length<2||!target||!validVenueCoords(target))return alert('請選擇至少兩個場館及有座標的保留場館');if(!confirm('將 '+groups.filter(g=>g.key!==target.key).map(g=>g.location).join('、')+' 合併至 '+target.location+'？將更新所有年度的相關行程。'))return;const keys=new Set(groups.map(g=>g.key)),before=events.value.filter(e=>keys.has(venueKey(e))).map(venueSnapshot),favoritesBefore=JSON.parse(JSON.stringify(favoriteVenues.value));const fields={location:target.location,lat:Number(target.lat),lng:Number(target.lng)};const next=events.value.map(e=>keys.has(venueKey(e))?{...e,...fields}:e);const fav=cleanFavoriteVenues(favoriteVenues.value.map(g=>keys.has(venueKey(g))?fields:g));if(!persistVenueChanges(next,fav))return;venueMergeUndo.value={before,after:next.filter(e=>before.some(b=>b.id===e.id)).map(venueSnapshot),favoritesBefore,favoritesAfter:JSON.parse(JSON.stringify(fav))};resetVenueSelection();};
const undoVenueMerge=()=>{const u=venueMergeUndo.value;if(!u)return;const same=(a,b)=>a&&a.location===b.location&&a.lat===b.lat&&a.lng===b.lng;if(u.after.some(b=>!same(events.value.find(e=>e.id===b.id),b))||JSON.stringify(favoriteVenues.value)!==JSON.stringify(u.favoritesAfter))return alert('合併後已有場館或收藏異動，無法安全復原。');if(!confirm('復原最近一次場館合併？'))return;const next=events.value.map(e=>{const old=u.before.find(b=>b.id===e.id);return old?{...e,...old}:e;});if(persistVenueChanges(next,u.favoritesBefore)){venueMergeUndo.value=null;resetVenueSelection();}};
const isFavoriteVenue=g=>favoriteVenues.value.some(x=>venueKey(x)===venueKey(g));
const toggleFavoriteVenue=g=>{if(isFavoriteVenue(g))favoriteVenues.value=favoriteVenues.value.filter(x=>venueKey(x)!==venueKey(g));else if(venueName(g)&&validVenueCoords(g))favoriteVenues.value=[...favoriteVenues.value,{location:venueName(g),lat:Number(g.lat),lng:Number(g.lng)}];};
const focusVenue=g=>{if(!validVenueCoords(g)||!map)return;showVenueList.value=false;stopReplay();map.setView([Number(g.lat),Number(g.lng)],15);};
const useFavoriteVenue=g=>{if(!g||!validVenueCoords(g))return;invalidateFormGeo();form.value.location=g.location;form.value.lat=g.lat;form.value.lng=g.lng;searchError.value='已帶入收藏場館座標，請確認地點';};
const correctionVenue=ref(null),correctionLat=ref(''),correctionLng=ref('');const mapCorrectionVenue=computed(()=>correctionVenue.value);const mapCorrectionCoords=computed(()=>correctionVenue.value&&validVenueCoords({lat:correctionLat.value,lng:correctionLng.value})?[Number(correctionLat.value),Number(correctionLng.value)]:null);const mapCorrectionBusy=ref(false);const startMapCorrection=g=>startDragCorrection(g);const cancelMapCorrection=()=>cancelVenueCorrection();const saveMapCorrection=()=>saveVenueCorrection();const onCorrectionClick=e=>{if(!correctionMarker)return;correctionMarker.setLatLng(e.latlng);correctionLat.value=e.latlng.lat;correctionLng.value=e.latlng.lng;};
const startVenueCorrection=g=>{correctionVenue.value={...g,key:venueKey(g)};correctionLat.value=g.lat??'';correctionLng.value=g.lng??'';};
let correctionMarker=null;
const cancelVenueCorrection=()=>{if(map){map.off('click',onCorrectionClick);if(correctionMarker)map.removeLayer(correctionMarker);}correctionMarker=null;correctionVenue.value=null;};
const startDragCorrection=g=>{if(!map||!validVenueCoords(g))return;stopReplay();map.closePopup();startVenueCorrection(g);showVenueList.value=false;if(correctionMarker)map.removeLayer(correctionMarker);map.setView([Number(g.lat),Number(g.lng)],16);correctionMarker=L.marker([Number(g.lat),Number(g.lng)],{draggable:true,zIndexOffset:1000}).addTo(map);map.off('click',onCorrectionClick);map.on('click',onCorrectionClick);correctionMarker.on('dragend',()=>{const p=correctionMarker.getLatLng();correctionLat.value=p.lat;correctionLng.value=p.lng;});};
const saveVenueCorrection=()=>{if(backupBusy.value)return alert('資料還原進行中');const g=correctionVenue.value,c={lat:correctionLat.value,lng:correctionLng.value};if(!g||!validVenueCoords(c))return alert('請輸入有效座標');const rows=events.value.filter(e=>venueKey(e)===g.key);if(!confirm('更新「'+g.location+'」所有年度共 '+rows.length+' 筆活動及相符收藏場館的位置？'))return;const coords={lat:Number(c.lat),lng:Number(c.lng)};const next=events.value.map(e=>venueKey(e)===g.key?{...e,...coords}:e);const fav=favoriteVenues.value.map(e=>venueKey(e)===g.key?{...e,...coords}:e);const key=currentUser.value?'idolEvents':'idolGuestEvents';const old=localStorage.getItem(key),oldFav=localStorage.getItem('idolFavoriteVenues');try{localStorage.setItem(key,JSON.stringify(next));localStorage.setItem('idolFavoriteVenues',JSON.stringify(fav));}catch(err){try{old===null?localStorage.removeItem(key):localStorage.setItem(key,old);oldFav===null?localStorage.removeItem('idolFavoriteVenues'):localStorage.setItem('idolFavoriteVenues',oldFav);}catch(e){}return alert('儲存失敗，未套用位置');}events.value=next;favoriteVenues.value=cleanFavoriteVenues(fav);cancelVenueCorrection();if(activeTab.value==='map')nextTick(()=>initMap(true));};

const initMap = (preserveView = false) => {
    if (!map) {
        map = L.map('map-container',{zoomControl:false,doubleClickZoom:false}).setView([23.6978,120.9605],7);
        L.control.zoom({position:'bottomright'}).addTo(map);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
    } else {
        map.invalidateSize();
    }

    // 關鍵：先清空舊的點與線
    markers.forEach(m => map.removeLayer(m));
    markers = [];

    // 根據選定年度過濾
    const baseEvents = mapFilteredEvents.value;

    const sortedEvents = [...baseEvents]
        .filter(validVenueCoords)
        .sort((a, b) => new Date(a.date) - new Date(b.date));

    if (sortedEvents.length === 0) return;

    // 重新畫點與畫線邏輯
    const pathCoords = sortedEvents.map(e => [e.lat, e.lng]);
    const groupPoints = {};
    sortedEvents.forEach(e => {
        const key = `${Number(e.lat).toFixed(4)}_${Number(e.lng).toFixed(4)}`;
        if (!groupPoints[key]) groupPoints[key] = [];
        groupPoints[key].push(e);
    });

    // 將使用者輸入視為純文字，避免活動名稱破壞 Leaflet 彈窗結構。
    const escapePopupText = (value) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    Object.values(groupPoints).forEach(eventsAtLoc => {
        const latest = eventsAtLoc[eventsAtLoc.length - 1];
        const color = /^#[0-9a-f]{6}$/i.test(getEventColor(latest))?getEventColor(latest):'#27243B';
const pinIcon = L.divIcon({
            className: '',
            iconSize: [24, 30],
            iconAnchor: [12, 28],
            popupAnchor: [0, -26],
            html: '<div style="width:24px;height:30px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.22));">'
                + '<svg viewBox="0 0 24 30" width="24" height="30" aria-hidden="true">'
                + '<path d="M12 0C5.7 0 .8 4.9.8 11.1c0 8.1 11.2 18.2 11.2 18.2s11.2-10.1 11.2-18.2C23.2 4.9 18.3 0 12 0Z" fill="' + color + '" stroke="#fff" stroke-width="2"/>'
                + '<circle cx="12" cy="11" r="3.5" fill="#fff"/></svg></div>'
        });
        const marker = L.marker([latest.lat, latest.lng], { icon: pinIcon, keyboard: true, title: '查看此地點活動' }).addTo(map);
        let popup = `<div style="min-width:210px;max-width:280px;"><div style="max-height:min(45dvh,380px);overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;">`;
        [...eventsAtLoc].reverse().forEach(ev => {
            popup += `<div style="border-bottom:1px dashed #eee; margin-bottom:5px; padding-bottom:5px;">
                <b style="color:${escapePopupText(getEventColor(ev))}">${escapePopupText(ev.artist)}</b><br>
                <button type="button" data-preview-index="${eventsAtLoc.indexOf(ev)}" style="display:inline-block;text-align:left;font-size:12px;color:inherit;background:transparent;border:0;padding:0;cursor:pointer">${escapePopupText(ev.title)}</button><br>
                <small style="color:#666">📅 ${escapePopupText(ev.date)}</small>
            </div>`;
        });
        popup += `</div></div>`;
        marker.bindPopup(popup, { maxWidth: 320, autoPan: true, keepInView: true, className: "event-map-popup" });
        marker.on('popupopen', (evt) => { const root=evt.popup.getElement();root?.querySelectorAll('[data-preview-index]').forEach(btn=>{btn.onclick=()=>{const e=eventsAtLoc[Number(btn.dataset.previewIndex)];if(e)openEventPreview(e);};}); const scroller = root?.querySelector('[style*="overflow-y:auto"]'); if (scroller) { scroller.scrollTop = 0; L.DomEvent.disableScrollPropagation(scroller); L.DomEvent.disableClickPropagation(scroller); requestAnimationFrame(() => { scroller.scrollTop = 0; }); } });
        markers.push(marker);
    });

    const routeGroups = new Map();
    sortedEvents.forEach(e => {
        const year = /^\d{4}-/.test(String(e.date || '')) ? String(e.date).slice(0,4) : '__undated__';
        if (!routeGroups.has(year)) routeGroups.set(year, []);
        routeGroups.get(year).push([Number(e.lat), Number(e.lng)]);
    });
    for (const coords of routeGroups.values()) {
        if (coords.length <= 1) continue;
        const polyline = L.polyline(coords, { color: themeColor.value, weight: 3, opacity: 0.6, dashArray: '10, 15' }).addTo(map);
        markers.push(polyline);
    }
    if (!preserveView && pathCoords.length > 0) map.fitBounds(pathCoords, { padding: [50, 50] });
};





// 年度足跡重播：只讀取現有活動，不變更原始行程、地圖路線或里程公式。
const replayPlaying = ref(false);
const replayPaused = ref(false);
const replayIndex = ref(-1);
const replayEvent = ref(null);
let replayTimer = null;
let replayMarker = null;
const replayStops=computed(()=>mapFilteredEvents.value.filter(validVenueCoords).slice().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||String(a.time||'').localeCompare(String(b.time||''))));
const clearReplayTimer = () => { if (replayTimer !== null) clearTimeout(replayTimer); replayTimer = null; };
const clearReplayMarker = () => { if (map && replayMarker) { replayMarker.closePopup(); map.removeLayer(replayMarker); } replayMarker = null; };
const stopReplay = () => {
    clearReplayTimer();
    replayPlaying.value = false;
    replayPaused.value = false;
    replayIndex.value = -1;
    replayEvent.value = null;
    clearReplayMarker();
};
const showReplayStop = (index, focus=true) => {
    const stop = replayStops.value[index];
    if (!stop || !map) { stopReplay(); return; }
    replayIndex.value = index;
    replayEvent.value = stop;
    const coords = [Number(stop.lat), Number(stop.lng)];
    if (focus) {
        const zoom = Math.max(map.getZoom(), 15);
        const target = map.project(L.latLng(coords), zoom).add([0, -65]);
        map.flyTo(map.unproject(target, zoom), zoom, { duration: 0.65 });
    }
};
const replaySameYear = (a,b) => /^\d{4}-/.test(String(a?.date||'')) && String(a.date).slice(0,4) === String(b?.date||'').slice(0,4);
const animateReplayTravel = (from,to,done) => {
    if (!map || !validVenueCoords(from) || !validVenueCoords(to) || !replaySameYear(from,to)) { done(); return; }
    const start=[Number(from.lat),Number(from.lng)], end=[Number(to.lat),Number(to.lng)];
    const km=calculateKm(start[0],start[1],end[0],end[1]);
    if (!Number.isFinite(km) || km < 40) {
        map.flyTo(end, Math.max(map.getZoom(),14), {duration:0.7});
        replayTimer=setTimeout(done,720);
        return;
    }
    const bounds=L.latLngBounds([start,end]);
    map.fitBounds(bounds,{padding:[70,70],maxZoom:8,animate:true,duration:0.55});
    replayTimer=setTimeout(() => {
        if(!replayPlaying.value) return;
        map.flyTo(end, 15, {duration:1.25});
        replayTimer=setTimeout(done,1280);
    },580);
};
const advanceReplay = () => {
    if (!replayPlaying.value) return;
    const next = replayIndex.value + 1;
    if (next >= replayStops.value.length) { replayPlaying.value = false; replayPaused.value = false; clearReplayTimer(); return; }
    const previous = replayIndex.value >= 0 ? replayStops.value[replayIndex.value] : null;
    const arrive = () => {
        if (!replayPlaying.value) return;
        showReplayStop(next, false);
        replayTimer = setTimeout(advanceReplay, 2200);
    };
    if (previous) animateReplayTravel(previous,replayStops.value[next],arrive);
    else {
        showReplayStop(next,true);
        replayTimer=setTimeout(advanceReplay,2200);
    }
};
const pauseReplay = () => {
    if (!replayPlaying.value) return;
    clearReplayTimer();
    replayPlaying.value = false;
    replayPaused.value = true;
    if (map) map.stop();
};
const startReplay = () => {
    if (mapCorrectionVenue.value || replayPlaying.value || !replayStops.value.length || !map) return;
    showVenueList.value = false;
    map.closePopup();
    if (replayPaused.value && replayIndex.value >= 0) {
        replayPaused.value = false;
        replayPlaying.value = true;
        replayTimer = setTimeout(advanceReplay, 900);
        return;
    }
    stopReplay();
    map.invalidateSize();
    replayPlaying.value = true;
    advanceReplay();
};
const jumpReplayStop = (index) => {
    if (mapCorrectionVenue.value || !map || !replayStops.value.length || index < 0 || index >= replayStops.value.length) return;
    showVenueList.value = false;
    map.closePopup();
    clearReplayTimer();
    replayPlaying.value = false;
    replayPaused.value = true;
    map.stop();
    showReplayStop(index,true);
};
const previousReplayStop = () => jumpReplayStop(replayIndex.value - 1);
const nextReplayStop = () => jumpReplayStop(replayIndex.value < 0 ? 0 : replayIndex.value + 1);
const openReplayEvent=()=>{if(replayEvent.value)openEventPreview(replayEvent.value,{sheet:true});};
watch([selectedMapYear,selectedMapArtist,selectedMapCategory], stopReplay);
watch(activeTab, tab => { if (tab !== 'map') {stopReplay();cancelVenueCorrection();showVenueList.value=false;} });
watch(events, stopReplay, { deep: true });

                // Calendar
                const showCalendarOptions = (event) => {
                    calendarEvent.value = event;
                    showCalendarModal.value = true;
                };

                const addToiCal = () => {
                    showCalendarModal.value = false;
                    const event = calendarEvent.value;
                    if (!event) return;
                    
                    const { title, date, time, location, artist } = event;
                    const startDateTime = new Date(`${date}T${time}`).toISOString().replace(/-|:|\.\d+/g, "");
                    const endDateTime = new Date(new Date(`${date}T${time}`).getTime() + 3*60*60*1000).toISOString().replace(/-|:|\.\d+/g, "");
                    const icsContent = `BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nSUMMARY:${title} - ${artist}\nDTSTART:${startDateTime}\nDTEND:${endDateTime}\nLOCATION:${location}\nDESCRIPTION:追星日記行程\nEND:VEVENT\nEND:VCALENDAR`;
                    
                    const blob = new Blob([icsContent], { type: 'text/calendar' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url; a.download = `${title}.ics`;
                    document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
                };
                const addToGoogleCalendar = () => {
                    showCalendarModal.value = false;
                    const event = calendarEvent.value;
                    if (!event) return;

                    const { title, date, time, location, artist } = event;
                    const start = date.replace(/-/g, '') + 'T' + time.replace(/:/g, '') + '00';
                    const endDateObj = new Date(new Date(`${date}T${time}`).getTime() + 3*60*60*1000);
                    const endHours = String(endDateObj.getHours()).padStart(2, '0');
                    const endMinutes = String(endDateObj.getMinutes()).padStart(2, '0');
                    const endSeconds = String(endDateObj.getSeconds()).padStart(2, '0');
                    const end = endDateObj.toLocaleDateString('sv-SE').replace(/-/g, '') + 'T' + endHours + endMinutes + endSeconds;
                    const gCalLink = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title + ' - ' + artist)}&dates=${start}/${end}&details=${encodeURIComponent('追星日記行程: ' + title)}&location=${encodeURIComponent(location)}&sf=true&output=xml`;
                    
                    window.open(gCalLink, '_blank');
                };
                // Ticket Logic
                const showTicket = (evt) => {
                    ticketEvent.value = evt;
                    showTicketModal.value = true;
                }

                const downloadBackup = () => {
                    // 外部完整備份，不接觸資料庫寫入。
                    try {
                        const snapshot = {
                            backupFormat: 'idol-tracker-full',
                            backupVersion: 1,
                            exportedAt: new Date().toISOString(),
                            data: {
                                events: JSON.parse(JSON.stringify(events.value)),
                                fandoms: JSON.parse(JSON.stringify(fandoms.value)),
                                customTitle: customTitle.value,
                                themeColor: themeColor.value,
                                yearlyBudget: yearlyBudget.value,
                                yearlyBudgets: {...yearlyBudgets.value},
                                favoriteVenues: JSON.parse(JSON.stringify(favoriteVenues.value)),
                                commonChecklist: [...commonChecklist.value],
            expenseCategories: JSON.parse(JSON.stringify(expenseCategories.value)),
            expenseRules: {...expenseRules.value},
                                activityCategories: JSON.parse(JSON.stringify(activityCategoryMap.value)),
                                confirmedSeries: JSON.parse(JSON.stringify(confirmedSeries.value)),
                                rejectedSeries: JSON.parse(JSON.stringify(rejectedSeries.value))
                            }
                        };
                        const json = JSON.stringify(snapshot, null, 2);
                        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
                        const objectUrl = URL.createObjectURL(blob);
                        const link = document.createElement('a');
                        link.href = objectUrl;
                        link.download = 'idol_tracker_full_backup_' +
                            new Date().toLocaleDateString('sv-SE') + '_' +
                            new Date().toTimeString().slice(0, 8).replace(/:/g, '-') + '.json';
                        document.body.appendChild(link);
                        link.click();
                        link.remove();
                        setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
                    } catch (error) {
                        console.error('完整備份匯出失敗:', error);
                        alert('備份匯出失敗，請勿清除瀏覽器資料。');
                    }
                };
                const backupBusy=ref(false);
                const restoreBackup = (event) => {
                    const file = event.target.files && event.target.files[0];
                    if (!file||backupBusy.value||isInitializing.value) return;backupBusy.value=true;
                    // 還原前必須先驗證格式；絕不把不認識的 JSON 當成空資料。
                    const reader = new FileReader();
                    reader.onload = (e) => {
                        try {
                            const parsed = JSON.parse(e.target.result);
                            const isLegacy = Array.isArray(parsed);
                            const isFull = parsed &&
                                parsed.backupFormat === 'idol-tracker-full' &&
                                parsed.backupVersion === 1 &&
                                parsed.data && Array.isArray(parsed.data.events) &&
                                Array.isArray(parsed.data.fandoms);
                            if (!isLegacy && !isFull) {
                                alert('不支援的備份格式，沒有變更任何資料。');
                                return;
                            }
                            const restoreData = isLegacy ? { events: parsed } : parsed.data;
                            if(currentUser.value&&!cloudReady.value){alert('雲端尚未載入完成，已取消還原。');return;}
                            if (!restoreData.events.every(item => item && typeof item === 'object' && !Array.isArray(item) && typeof item.date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date) && (item.expenses==null||Array.isArray(item.expenses)&&item.expenses.every(x=>x&&typeof x==='object'&&!Array.isArray(x))) && (item.checklist==null||Array.isArray(item.checklist)&&item.checklist.every(x=>x&&typeof x==='object'&&!Array.isArray(x)))) || (isFull&&!restoreData.fandoms.every(f=>f&&typeof f==='object'&&!Array.isArray(f)&&typeof f.name==='string'))) {
                                alert('行程資料格式異常，已取消還原。');
                                return;
                            }
                            const summary = '這份備份包含 ' + restoreData.events.length +
                                ' 筆行程' + (isFull ? '、' + restoreData.fandoms.length +
                                ' 筆紀念日與個人設定' : '（舊版格式，僅還原行程）') +
                                '。\n還原後會取代目前對應的資料並同步到雲端。\n確定繼續嗎？';
                            if (!confirm(summary+'\n建議先下載目前的完整備份。')) return;
                            const isMap=v=>v&&typeof v==='object'&&!Array.isArray(v);
                            const nextEvents=restoreData.events.map(e=>({...e,expenses:Array.isArray(e.expenses)?e.expenses:[],checklist:Array.isArray(e.checklist)?e.checklist:[]}));
                            const nextFandoms=isFull?restoreData.fandoms:fandoms.value;
                            const nextTitle=isFull&&typeof restoreData.customTitle==='string'?restoreData.customTitle:customTitle.value;
                            const nextTheme=isFull&&/^#[0-9a-fA-F]{6}$/.test(restoreData.themeColor||'')?restoreData.themeColor:themeColor.value;
                            const nextBudgets=isFull&&isMap(restoreData.yearlyBudgets)?cleanBudgets(restoreData.yearlyBudgets):{...yearlyBudgets.value};
                            if(isFull&&!restoreData.yearlyBudgets&&Number(restoreData.yearlyBudget)>0&&Number.isFinite(Number(restoreData.yearlyBudget)))nextBudgets[currentBudgetYear.value]=Number(restoreData.yearlyBudget);
                            const nextCats=isFull&&Array.isArray(restoreData.expenseCategories)?cleanExpenseCategories(restoreData.expenseCategories):expenseCategories.value;
                            const labels=new Set([...nextCats.map(c=>c.name),'未分類支出']);
                            const nextRules=Object.fromEntries(Object.entries(isFull&&isMap(restoreData.expenseRules)?restoreData.expenseRules:expenseRules.value).filter(([k,v])=>k&&labels.has(v)));
                            const nextFav=isFull&&Array.isArray(restoreData.favoriteVenues)?cleanFavoriteVenues(restoreData.favoriteVenues):favoriteVenues.value;
                            const nextCheck=isFull&&Array.isArray(restoreData.commonChecklist)?cleanChecklistItems(restoreData.commonChecklist):commonChecklist.value;
                            const nextActivity=isFull&&isMap(restoreData.activityCategories)?restoreData.activityCategories:activityCategoryMap.value;
                            const nextConfirmed=isFull&&isMap(restoreData.confirmedSeries)?restoreData.confirmedSeries:confirmedSeries.value;
                            const nextRejected=isFull&&isMap(restoreData.rejectedSeries)?restoreData.rejectedSeries:rejectedSeries.value;
                            const key=currentUser.value?'idolEvents':'idolGuestEvents';
                            const writes={[key]:JSON.stringify(nextEvents)};
                            if(isFull)Object.assign(writes,{fandomFandoms:JSON.stringify(nextFandoms),appTitle:nextTitle,idolTheme:nextTheme,idolYearlyBudget:String(nextBudgets[currentBudgetYear.value]||0),idolYearlyBudgets:JSON.stringify(nextBudgets),idolExpenseCategories:JSON.stringify(nextCats),idolExpenseRules:JSON.stringify(nextRules),idolFavoriteVenues:JSON.stringify(nextFav),idolCommonChecklist:JSON.stringify(nextCheck),idolActivityCategories:JSON.stringify(nextActivity),idolConfirmedSeries:JSON.stringify(nextConfirmed),idolRejectedSeries:JSON.stringify(nextRejected)});
                            const prior=Object.fromEntries(Object.keys(writes).map(k=>[k,localStorage.getItem(k)]));
                            // No reactive state or cloud update until all local writes succeed.
                            const written=[];
                            try{for(const [k,v] of Object.entries(writes)){localStorage.setItem(k,v);written.push(k);}}
                            catch(err){let rollbackOK=true;for(const k of written.reverse()){try{prior[k]===null?localStorage.removeItem(k):localStorage.setItem(k,prior[k]);}catch(e){rollbackOK=false;}}alert(rollbackOK?'儲存空間不足或無法寫入，已取消還原。':'儲存還原失敗，部分本機資料可能未復原；請勿重新整理，先匯出目前資料。');return;}
                            events.value=nextEvents;
                            if(isFull){fandoms.value=nextFandoms;customTitle.value=nextTitle;themeColor.value=nextTheme;yearlyBudgets.value=nextBudgets;expenseCategories.value=nextCats;expenseRules.value=nextRules;favoriteVenues.value=nextFav;commonChecklist.value=nextCheck;activityCategoryMap.value=nextActivity;confirmedSeries.value=nextConfirmed;rejectedSeries.value=nextRejected;}
                            // Explicitly queue the complete restored snapshot, including category settings.
                            syncToCloud();
                            showSettingsModal.value = false;
                            alert('備份已載入。若已登入且同步正常，系統會自動儲存至雲端。');
                        } catch (error) {
                            console.error('備份還原失敗:', error);
                            alert('備份讀取失敗，原有資料未變更。');
                        } finally {
                            event.target.value = '';backupBusy.value=false;
                        }
                    };
                    reader.onerror = reader.onabort = ()=>{backupBusy.value=false;event.target.value='';alert('檔案讀取失敗，沒有變更資料。');};
                    reader.readAsText(file);
                };

                const processImport = () => {
                    try {
                        const data = JSON.parse(importJson.value);
                        if (Array.isArray(data)) {
                            const newEvts = data.map(d => {
                                let title = d.title || d['活動名稱'] || '未命名活動';
                                let artist = d.artist || d['歌手'] || '';
                      
                                let location = d.location || d['地點'] || '';
               
                                let time = d.time || d['時間'] || '00:00';
                             
                                let color = d.color || d['應援色'] || ''; 
                                let seat = d.seat || d['座位'] || '';
              
                                let memo = d.memo || d['心得'] || '';
                                let rawDate = d.date || d['日期'] || '';
                   
                 
                                let formattedDate = new Date().toLocaleDateString('sv-SE');
                                if (rawDate) {
                                    const str = String(rawDate).trim();
                                    if (/^\d{6}$/.test(str)) formattedDate = `20${str.substring(0, 2)}-${str.substring(2, 4)}-${str.substring(4, 6)}`;
                                    else if (/^\d{8}$/.test(str)) formattedDate = `${str.substring(0, 4)}-${str.substring(4, 6)}-${str.substring(6, 8)}`;
                                    else if (str.includes('-') || str.includes('/')) formattedDate = str.replace(/\//g, '-');
                                }
                                
                                let expenses = [];
                                if (d.expenses && Array.isArray(d.expenses)) {
                   
                                    expenses = d.expenses.map(exp => ({
                                        item: exp.item || exp['項目'] || '未分類',
                           
                                        amount: Number(exp.amount) || Number(exp['金額']) || 0
                                    
                                    })).filter(exp => exp.amount > 0);
                                } else {
                                    let price = d.price || d['票價'] || d['金額'] || 0;
                                    if (price > 0) expenses.push({ item: '門票', amount: price });
                                }
                                
                                return { id: Date.now()+Math.random(), title, artist, date: formattedDate, time, location, color, expenses, seat, memo, checklist: [], lat: null, lng: null, coverUrl: '', sticker: '' };
                            });
                            events.value = [...events.value, ...newEvts];
                            showImportModal.value = false;
                            alert(`成功匯入 ${newEvts.length} 筆！`);
                        } else { alert('格式錯誤');
                        }
                    } catch(e) { alert('JSON 格式錯誤');
                    }
                };
                
                const importMode = ref('table');
                const readImportFile = async event => {
                    const file = event.target.files && event.target.files[0];
                    if (!file) return;
                    if (file.size > 1024 * 1024) { alert('檔案請小於 1MB'); return; }
                    try {
                        importJson.value = await file.text();
                        importMode.value = file.name.toLowerCase().endsWith('.json') ? 'json' : 'file';
                    } catch(e) { alert('無法讀取檔案'); }
                };
                const parseImportTable = source => {
                    const lines = source.trim().split(/\r?\n/).filter(x => x.trim());
                    const delimiter = lines[0].includes('\t') ? '\t' : ',';
                    const splitLine = line => {
                        const cells = []; let cell = '', quoted = false;
                        for (let i = 0; i < line.length; i++) {
                            const ch = line[i];
                            if (ch === '"') {
                                if (quoted && line[i+1] === '"') { cell += '"'; i++; }
                                else quoted = !quoted;
                            } else if (ch === delimiter && !quoted) { cells.push(cell.trim()); cell = ''; }
                            else cell += ch;
                        }
                        cells.push(cell.trim()); return cells;
                    };
                    const headers = splitLine(lines.shift()).map(x => x.replace(/^\uFEFF/, '').trim());
                    if (!headers.some(x => ['日期','date'].includes(x.toLowerCase())) ||
                        !headers.some(x => ['活動名稱','title'].includes(x.toLowerCase()))) {
                        throw new Error('表格第一列需要「日期」和「活動名稱」欄位');
                    }
                    return lines.map(line => {
                        const values = splitLine(line); const row = {};
                        headers.forEach((h,i) => { row[h] = values[i] || ''; }); return row;
                    });
                };
                const importPreview=ref(null);
watch([importJson,importMode,showImportModal],()=>{importPreview.value=null;});
const importKey=e=>JSON.stringify([e.date,String(e.title||'').trim().toLowerCase(),normalizedArtists(e).map(x=>x.trim().toLowerCase()).sort().join('|'),String(e.time||'').trim()]);
const processImportSafe = async () => { importPreview.value=null;
                    
                    if (currentUser.value && !cloudReady.value) {
                        alert('雲端資料尚未載入完成，請稍後再匯入。');
                        return;
                    }
                    try {
                        let source = importJson.value.trim();
                        if (!source) { alert(importMode.value === 'json' ? '請先貼上 JSON 行程資料。' : '請先貼上含標題列的表格資料。'); return; }
                        if (source.startsWith('```')) {
                            source = source.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
                        }
                        const parsed = (importMode.value === 'json' || source.startsWith('[') || source.startsWith('{')) ? JSON.parse(source) : parseImportTable(source);
                        if (parsed && parsed.backupFormat === 'idol-tracker-full') {
                            alert('這是完整備份檔。請使用「設定 → 還原資料」選取檔案；儀表板的匯入只新增行程。');
                            return;
                        }
                        const data = Array.isArray(parsed) ? parsed :
                            (parsed && Array.isArray(parsed.events) ? parsed.events : null);
                        if (!data) { alert('請貼上 JSON 行程陣列，或含 events 陣列的物件。'); return; }
                        if (!data.length) { alert('沒有可匯入的行程；原資料不變。'); return; }
                        const formatDate = raw => {
                            const s = String(raw || '').trim();
                            let value = s;
                            if (/^\d{6}$/.test(s)) value = '20' + s.slice(0,2) + '-' + s.slice(2,4) + '-' + s.slice(4,6);
                            else if (/^\d{8}$/.test(s)) value = s.slice(0,4) + '-' + s.slice(4,6) + '-' + s.slice(6,8);
                            else value = s.replace(/\//g, '-');
                            if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
                            const d = new Date(value + 'T12:00:00');
                            return !Number.isNaN(d.getTime()) && d.toLocaleDateString('sv-SE') === value ? value : null;
                        };
                        const invalid=[];const valid=[];
data.forEach((d,i)=>{const reasons=[];if(!d||typeof d!=='object'||Array.isArray(d)){invalid.push({row:i+1,reason:'行程必須是物件'});return;}if(!formatDate(d.date??d['日期']))reasons.push('日期錯誤');if(!String(d.title??d['活動名稱']??'').trim())reasons.push('缺少活動名稱');if(!normalizedArtists({...d,artist:d.artist??d['歌手']??''}).length)reasons.push('缺少藝人');if(d.expenses!=null&&!Array.isArray(d.expenses))reasons.push('支出必須為清單');if(!Array.isArray(d.expenses)&&(!Number.isFinite(Number(d.price??d['票價']??d['金額']??0))||Number(d.price??d['票價']??d['金額']??0)<0))reasons.push('票價格式錯誤');if(Array.isArray(d.expenses)&&d.expenses.some(e=>!e||typeof e!=='object'||!Number.isFinite(Number(e.amount??e['金額']??0))||Number(e.amount??e['金額']??0)<0))reasons.push('支出格式錯誤');if(reasons.length)invalid.push({row:i+1,reason:reasons.join('、'),title:String(d.title??d['活動名稱']??'')});else valid.push({d,row:i+1});});
const incoming = valid.map(({d,row}) => {
                            const expenses = Array.isArray(d.expenses)
                                ? d.expenses.map(e => ({...e,item:e.item || e['項目'] || '未分類',
                                    amount:Number(e.amount ?? e['金額'] ?? 0)}))
                                    .filter(e => Number.isFinite(e.amount) && e.amount >= 0)
                                : (() => {
                                    const amount = Number(d.price ?? d['票價'] ?? d['金額'] ?? 0);
                                    return Number.isFinite(amount) && amount > 0 ? [{item:'門票',amount}] : [];
                                  })();
                            return {
                                row, id: Date.now() + Math.random(), activitySources:cleanActivitySources(d.activitySources),
                                title: String(d.title ?? d['活動名稱']).trim(),
                                artist: normalizedArtists({...d,artist:d.artist??d['歌手']??''}).join('、'),
                                artists: normalizedArtists({...d,artist:d.artist??d['歌手']??''}),
                                date: formatDate(d.date ?? d['日期']),
                                time: d.time || d['時間'] || '',
                                location: d.location || d['地點'] || '',
                                color: d.color || d['應援色'] || '',
                                expenses,
                                seat: d.seat || d['座位'] || '',
                                memo: d.memo || d['心得'] || '',
                                checklist: Array.isArray(d.checklist) ? d.checklist : [],
                                lat: d.lat == null || String(d.lat).trim()==='' ? null : Number(d.lat),
                                lng: d.lng == null || String(d.lng).trim()==='' ? null : Number(d.lng),
                                coverUrl: d.coverUrl || '',
                                sticker: d.sticker || ''
                            };
                        });
                        const seen=new Set(events.value.map(importKey));const additions=[],duplicates=[];
for(const e of incoming){const key=importKey(e);if(seen.has(key))duplicates.push(e);else{seen.add(key);additions.push(e);}}
importPreview.value={additions,duplicates,invalid,originalCount:events.value.length};
} catch (error) {
                        console.error('JSON 匯入失敗:', error);
                        alert(importMode.value === 'json' ? 'JSON 格式有誤，請檢查引號、逗號、括號。沒有修改資料。' : '表格格式有誤：' + (error.message || '請確認標題列及分隔格式') + '。沒有修改資料。');
                    }
                };

const confirmImportPreview=()=>{if(backupBusy.value||isInitializing.value||loadError.value)return;const p=importPreview.value;if(!p||p.invalid.length||!p.additions.length)return;if(currentUser.value&&!cloudReady.value)return alert('雲端尚未就緒');const seen=new Set(events.value.map(importKey));if(p.additions.some(e=>seen.has(importKey(e)))){processImportSafe();return alert('原有資料已變更，請重新確認預覽');}const merged=[...events.value,...p.additions.map(({row,...e})=>e)];try{const serialized=JSON.stringify(merged);localStorage.setItem(currentUser.value?'idolEvents':'idolGuestEvents',serialized);}catch(e){return alert('本機儲存失敗，原有行程未變更。');}events.value=merged;importJson.value='';showImportModal.value=false;alert('已匯入 '+p.additions.length+' 筆行程，略過 '+p.duplicates.length+' 筆重複行程。');};
                // Base64 檔案上傳處理函數
                const imageUploadBusy=ref(false);
const coverUsage=computed(()=>window.IdolPlannerCoverMedia?.summarizeCovers(events.value,fandoms.value)||null);
let imageUploadToken=0;
let cancelImageDecode=null;
const cancelImageUpload=()=>{imageUploadToken++;cancelImageDecode?.();cancelImageDecode=null;imageUploadBusy.value=false;};
const handleFileUpload=async(event,type)=>{
 const input=event.target,file=input.files?.[0];if(!file)return;
 input.value='';
 if(!['event','fandom'].includes(type))return;
 const media=window.IdolPlannerCoverMedia;if(!media){alert('圖片模組未載入，原圖片保留。請重新整理後再試。');return;}
 const validation=media.validateFile(file);if(validation){alert(validation);return;}
 if(imageUploadBusy.value)return;
 const target=type==='event'?form:fandomForm,field='coverUrl',original=target.value,oldCover=original[field],token=++imageUploadToken;
 imageUploadBusy.value=true;
 let url='';
 try{
  url=URL.createObjectURL(media.nativeDecodeFile?media.nativeDecodeFile(file):file);
  const img=new Image();
  await new Promise((resolve,reject)=>{let timer;const finish=error=>{clearTimeout(timer);img.onload=img.onerror=null;if(token===imageUploadToken)cancelImageDecode=null;if(error)reject(error);else resolve();};cancelImageDecode=()=>finish(new Error('已取消圖片處理'));timer=setTimeout(()=>finish(new Error('圖片讀取逾時')),20000);img.onload=()=>finish();img.onerror=()=>finish(new Error('無法解碼圖片'));img.src=url;});
  if(token!==imageUploadToken||target.value!==original)return;
  const data=media.encodeCover(img,()=>document.createElement('canvas'));
  if(token===imageUploadToken&&target.value===original&&original[field]===oldCover&&!original.useUrl)original[field]=data;
 }catch(error){if(token===imageUploadToken)alert(media.decodeErrorMessage?media.decodeErrorMessage(file):'圖片處理失敗，原圖片保留。');}
 finally{if(url)URL.revokeObjectURL(url);if(token===imageUploadToken){cancelImageDecode=null;imageUploadBusy.value=false;}}
};
                
                const { formatMoney, getDay, getMonth, getDaysDiff } = window.IdolPlannerEvents;

const generateShareImageLegacy = () => {
    const element = document.getElementById('share-template');
    if (!element) return;

    console.log("正在生成圖片...");

    html2canvas(element, {
        useCORS: true,
        scale: 2,               // 建議設為 2，避免手機上圖檔過大下載失敗
        backgroundColor: '#f8fafc',
        windowWidth: 375,       // 鎖定模擬視窗寬度
        width: 375,             // 鎖定擷取範圍寬度
        x: 0,                   // 強制從水平 0 的位置開始抓取
        y: 0,                   // 強制從垂直 0 的位置開始抓取
        scrollX: 0,
        scrollY: 0,
        onclone: (clonedDoc) => {
            const clonedElement = clonedDoc.getElementById('share-template');
            // 關鍵：在克隆的文件中將其置頂、靠左，並消除任何外距
            clonedElement.style.position = 'fixed';
            clonedElement.style.top = '0';
            clonedElement.style.left = '0';
            clonedElement.style.margin = '0';
            clonedElement.style.padding = '30px'; // 保持你原本的內距
            clonedElement.style.display = 'flex';
        }
    }).then(canvas => {


        canvas.toBlob((blob) => {
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `${selectedYear.value}_追星成就回顧.png`;
            
            // 模擬點擊下載
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            
            // 釋放記憶體
            setTimeout(() => URL.revokeObjectURL(url), 100);
        }, 'image/png');
    }).catch(err => {
        console.error("生成失敗:", err);
    });
};








                const generateShareImage = async (mode = 'download') => {
                    if (shareBusy.value) return;
                    shareBusy.value = true;
                    shareError.value = '';
                    try {
                        if (mode === 'share' && shareImagePreview.value) {
                            const blob = await (await fetch(shareImagePreview.value)).blob();
                            const label = selectedYear.value === 'ALL' ? '全部' : String(selectedYear.value);
                            const filename = label + '_追星回顧_限時動態.png';
                            const file = new File([blob], filename, {type:'image/png'});
                            if (navigator.share && navigator.canShare && navigator.canShare({files:[file]})) {
                                try { await navigator.share({files:[file], title:'我的追星回顧'}); return; }
                                catch (err) { if (err.name === 'AbortError') return; }
                            }
                            const url = URL.createObjectURL(blob);
                            const link = document.createElement('a'); link.href = url; link.download = filename;
                            document.body.appendChild(link); link.click(); link.remove();
                            setTimeout(() => URL.revokeObjectURL(url), 60000);
                            return;
                        }
                        const element = document.getElementById('share-template');
                        if (!element) throw new Error('分享模板尚未載入');
                        await nextTick();
                        if (document.fonts && document.fonts.ready) await document.fonts.ready;
                        // Keep the live preview untouched. html-to-image captures the
                        // computed DOM layout through SVG foreignObject instead of
                        // html2canvas's reimplementation of text metrics (which caused
                        // iOS Safari headings and ranking rows to overlap).
                        if (!window.htmlToImage || !window.htmlToImage.toCanvas) {
                            throw new Error('圖片產生工具尚未載入，請重新整理後再試');
                        }
                        // Some mobile browsers intermittently fail at 3x rasterization.
                        // Retry at 2x without cache-busting rather than showing an error immediately.
                        let canvas;
                        try {
                            canvas = await window.htmlToImage.toCanvas(element, {
                                width: 360, height: 640, pixelRatio: 3,
                                backgroundColor: recapPalette.value.background,
                                cacheBust: true,
                                style: { width: '360px', height: '640px', transform: 'none' }
                            });
                        } catch (firstError) {
                            console.warn('Recap 3x export failed; retrying at 2x', firstError);
                            try {
                                canvas = await window.htmlToImage.toCanvas(element, {
                                    width: 360, height: 640, pixelRatio: 2,
                                    backgroundColor: recapPalette.value.background,
                                    cacheBust: false,
                                    style: { width: '360px', height: '640px', transform: 'none' }
                                });
                            } catch (secondError) {
                                console.warn('Recap html-to-image retry failed', secondError);
                                // A final lightweight foreignObject attempt is often
                                // more faithful than html2canvas on mobile Safari.
                                try {
                                    canvas = await window.htmlToImage.toCanvas(element, {
                                        width: 360, height: 640, pixelRatio: 1,
                                        backgroundColor: recapPalette.value.background,
                                        cacheBust: false,
                                        skipFonts: true,
                                        style: { width: '360px', height: '640px', transform: 'none' }
                                    });
                                } catch (thirdError) {
                                    console.warn('Recap lightweight export failed', thirdError);
                                }
                                if (!canvas && typeof window.html2canvas !== 'function') {
                                    throw new Error('PNG 工具均無法使用：' + String(secondError && secondError.message || secondError));
                                }
                                // Last-resort alternative renderer. Preserve the original
                                // 360x640 preview and avoid changing the visible DOM.
                                if (!canvas) try {
                                    canvas = await window.html2canvas(element, {
                                        scale: 2, width: 360, height: 640,
                                        backgroundColor: recapPalette.value.background,
                                        useCORS: true, logging: false,
                                        scrollX: 0, scrollY: 0,
                                        onclone: (doc) => {
                                            const node = doc.getElementById('share-template');
                                            if (node) {
                                                node.style.transform = 'none';
                                                node.style.width = '360px';
                                                node.style.height = '640px';
                                            }
                                        }
                                    });
                                } catch (fallbackError) {
                                    console.error('Recap fallback failed', {firstError, secondError, fallbackError});
                                    throw new Error('雙引擎產圖失敗：' + String(fallbackError && fallbackError.message || fallbackError));
                                }
                            }
                        }
                        if (mode === 'preview') { shareImagePreview.value = canvas.toDataURL('image/png'); return; }
                        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
                        if (!blob) throw new Error('圖片產生失敗');
                        const label = selectedYear.value === 'ALL' ? '全部' : String(selectedYear.value);
                        const filename = label + '_追星回顧_限時動態.png';
                        if (mode === 'share' && navigator.share && navigator.canShare) {
                            const file = new File([blob], filename, {type:'image/png'});
                            if (navigator.canShare({files:[file]})) {
                                try {
                                    await navigator.share({files:[file], title:'我的追星回顧'});
                                    return;
                                } catch (err) {
                                    if (err.name === 'AbortError') return;
                                }
                            }
                        }
                        const url = URL.createObjectURL(blob);
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = filename;
                        document.body.appendChild(link);
                        link.click();
                        link.remove();
                        setTimeout(() => URL.revokeObjectURL(url), 60000);
                    } catch (err) {
                        console.error('分享圖片產生失敗', err);
                        shareError.value = '圖片製作失敗：' + String(err && err.message || err).slice(0, 140) + '。請截圖回報此訊息。';
                    } finally {
                        shareBusy.value = false;
                    }
                };

                const getMapLink = (l) => l ?
                    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l)}` : '#';
                return { migrationState,migrationMessage,stageFormalStorage,activityApiAvailable,coverUsage,backupBusy,storageStatus,storageError,retryStorage,lookupWarnings,lookupYear,lookupSort,sortedLookupResults,lookupSources,openHistoricalSearch,normalizedArtists,visibleArtistCards,fandomEvents,fandomEventYears,fandomEventYear,fandomOpen,toggleFandomEvents,fandomVisibleEvents,recapHomeCoords,geoMode,clearHomeDraft,searchGeo,clearHomePoint,chooseVenueSuggestion,onVenueInput,suggestedArtistColor,mapCorrectionVenue,mapCorrectionCoords,mapCorrectionBusy,startMapCorrection,saveMapCorrection,cancelMapCorrection,yearlyBudgets,currentBudgetYear,resolveExpenseCategory,changeExpenseCategory,resetExpenseCategory,
                    events, activeTab, viewMode, themeColor, selectedYear, expandedEventId, customTitle, 
                    activityTypes,activityCategoryMap,confirmedSeries,rejectedSeries,showSeriesReview,seriesCandidateGroups,acceptSeries,rejectSeries,resetSeries,activityCategoryQuery,activityCategoryFilter,showActivityCategories,showCategoryPreview,activityGroups,filteredActivityGroups,setActivityGroupCategory,confirmSuggestedCategory,activityCategoryPending,categoryPreview,categoryFor,suggestActivityCategory,useCategoryStats,formActivityCategory,formCustomCategory,formCategoryTouched,confirmCategoryStats,revertCategoryStats,
                    showModal, showSettingsModal, showImportModal, openImportModal, diagnoseImport, showTicketModal, showCalendarModal, showChangelogModal, showFandomModal, fandomForm, isFandomEditing, editFandomIndex,
                    calendarEvent, ticketEvent, isEditing, form, artistDraft, addFormArtist, removeFormArtist, lookupExpanded, lookupMessage, lookupDraft, lookupFields, lookupQuery, lookupCountry, lookupLoading, lookupApiMessage, lookupResults, lookupSelected, lookupChosenArtists, searchActivityApi, selectLookupResult, applySelectedLookup, activitySearchUrl, openActivitySearch, applyLookupDraft, importJson, importMode, readImportFile, searchQuery,
                  
                    cssVars, greetingMessage, filteredEvents, upcomingCount, currentYearExpense, statsData, expenseCategoryStats, expenseBarBase, expenseCategories, expenseLabels, expenseRules, expenseOpen, expenseEdit, saveExpenseEdit, showExpenseManager, expenseDraft, expenseTransfers, expenseUndo, expenseRemoved, openExpenseManager, removeExpenseDraft, undoExpenseDraft, restoreExpenseDefaults, undoExpenseSettings, moveExpenseDraft, saveExpenseManager, previewEvent, previewPrivacy, previewSheetMode, previewSheetExpanded, previewSheetDragDelta, previewSheetTouchStart, previewSheetTouchMove, previewSheetTouchEnd, openEventPreview, closeEventPreview, budgetEditYear, budgetEditValue, budgetYears, openBudgetSettings, artistCards, datedArtists, undatedArtists, showUndatedArtists, undatedArtistQuery, filteredUndatedArtists,  favoriteVenues, showVenueList, venueListMode, venueListQuery, visibleVenueGroups, validVenueCoords, isFavoriteVenue, toggleFavoriteVenue, focusVenue, useFavoriteVenue, correctionVenue, correctionLat, correctionLng, startVenueCorrection, saveVenueCorrection, startDragCorrection, cancelVenueCorrection, mergeVenueKeys, mergeTargetKey, selectedMergeVenues, venueMergeUndo, mergeSelectedVenues, undoVenueMerge, recapMonthOpen, recapMonthDetails, recapDistanceDetails, selectedMapArtist, selectedMapCategory, mapArtists, mapSummaryExpanded, mapMarkerHintVisible, dismissMapMarkerHint, commonChecklist, showChecklistSettings, checklistDraft, openChecklistSettings, saveChecklistSettings, restoreChecklistDefaults, importPreview, confirmImportPreview, venueEdit, geoResults, geoBusy, geoMessage, formGeoResults, clearGeo, openVenueEdit, searchVenueGeo, selectVenueGeo, saveVenueEdit, selectFormGeo, presetColors, 
              
                    openModal, editEvent, closeModal, saveEvent, deleteEvent, toggleSettingsModal, setTheme, updateCustomTheme, processImport: processImportSafe, showChangelog, generateShareImage, openSharePreview, showShareModal, shareBusy, shareError, shareImagePreview, recapQuote, rerollRecapQuote, shareDistanceAvailable, shareDistanceLabel, 
                    toggleExpand, formatMoney, getDay, getMonth, getDaysDiff, getMapLink, 
                    calculateTotal, 
                    addExpenseItem, removeExpenseItem, addChecklistItem, removeChecklistItem, addDefaultChecklist, saveFandoms, addFandom, removeFandom, editFandom, closeFandomModal, openFandomModal, fandoms,
                    getEventColor, emotionalSummary, recapCities, recapHomeCity, recapHomeDraft, homeGeoResults, homeGeoBusy, homeGeoMessage, clearHomeSearch, searchHomeCity, saveHomePoint, recapKnownCities, recapFarthestCity, recapTopVenue, recapMonths, recapMonthMax, recapPalette, availableYears, searchCoordinates, windowVenueMatches, isSearching, searchError, mappedEventsCount, missingCoordsCount,
    
                    downloadBackup, restoreBackup, idolNagging, showCalendarOptions, addToiCal, addToGoogleCalendar, showTicket, getTicketPrice, updateAppTitle,
                    isColorLight, isThemeColorLight, headerTextColor, appVersion, changelogContent, calculateFandomDays, fandomMessageStatic, calculateDaysToNextDate, calculateYearsAndDaysSinceDebut, getBirthdayCongrats, 
                    getDebutCongrats, fandomColor, cleanActivitySources, removeActivitySource,
                    handleFileUpload, imageUploadBusy, 
replayPlaying, replayPaused, replayIndex, replayEvent, replayStops, startReplay, pauseReplay, stopReplay, previousReplayStop, nextReplayStop, openReplayEvent, selectedMapYear, filteredMapEventsCount, totalDistance, mapDistanceDetails, isYearlyPrivacy, isEventPrivacy, isStatsPrivacy, yearlyBudget, budgetNagging, currentUser, appLoginMode, relayPairCode, resumeLoginRelay, loginEmail, loginWithEmail, loginCode, loginSentEmail, loginBusy, loginMessage, verifyLoginCode, logout, lastSyncTime, isInitializing, loadError, retryCloudLoad, 

                };
            }
        }).mount('#app');

} catch(error) { console.error(error); const el=document.getElementById("boot-error"); if(el){el.hidden=false;el.textContent="網頁載入失敗："+(error.message||error)+"。請截圖回報，勿清除網站資料。";} }
