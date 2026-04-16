// @ts-nocheck
import React, { useState, useEffect, useRef } from 'react';
import { Search, Plus, Trash2, CheckCircle, Clock, Package, AlertCircle, FileText, ArrowRight, Database, RefreshCw, List, Settings, Mail, Upload, Minus, Lock, Unlock, Key, UserPlus, MapPin, Download, FileUp, Paperclip } from 'lucide-react';

// ============================================================================
// BƯỚC 1: CẤU HÌNH DATABASE FIREBASE
// ============================================================================
import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { getFirestore, collection, onSnapshot, doc, setDoc, updateDoc, deleteDoc, writeBatch } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAWQUm1ZmcHkScjh7sjM2uQb0YxrEwtDs8",
  authDomain: "kn-logistics.firebaseapp.com",
  projectId: "kn-logistics",
  storageBucket: "kn-logistics.firebasestorage.app",
  messagingSenderId: "1067718029881",
  appId: "1:1067718029881:web:7c2fa796f116220823d3e8"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const appId = 'kn-logistics-v1'; 
const getPublicCol = (colName: string) => collection(db, 'artifacts', appId, 'public', 'data', colName);
const getPublicDoc = (colName: string, docId: string) => doc(db, 'artifacts', appId, 'public', 'data', colName, docId);

// ============================================================================
// ĐỊNH NGHĨA CẤU TRÚC DỮ LIỆU (Giúp vượt qua bước kiểm tra tsc build)
// ============================================================================
interface Product {
  id: string;
  name: string;
}

interface Accountant {
  id: string;
  name: string;
  password?: string;
}

interface Store {
  id: string;
  name: string;
  accountantId: string;
  password?: string;
}

interface ReceiptItem {
  product: Product;
  quantity: number;
  note: string;
}

interface Receipt {
  id: string;
  date: string;
  creator: string;
  storeId: string;
  accountantId: string;
  items: ReceiptItem[];
  status: string;
  accNotes: string;
  generalNote: string;
  erpId: string;
  invoice?: { name: string, url: any };
}

const STATUSES: any = {
  NEW: { id: 'NEW', label: 'Mới gửi', color: 'bg-blue-100 text-blue-800' },
  RECEIVED: { id: 'RECEIVED', label: 'Kế toán tiếp nhận', color: 'bg-yellow-100 text-yellow-800' },
  WAITING_INVOICE: { id: 'WAITING_INVOICE', label: 'Chờ hóa đơn', color: 'bg-orange-100 text-orange-800' },
  INVOICE_PROVIDED: { id: 'INVOICE_PROVIDED', label: 'Đã có hóa đơn', color: 'bg-purple-100 text-purple-800' },
  COMPLETED: { id: 'COMPLETED', label: 'Đã nhập kho (ERP)', color: 'bg-green-100 text-green-800' }
};

const INITIAL_ACCOUNTANTS = [
  { id: 'KT_SANG', name: 'Sang', password: '123' },
  { id: 'KT_MINH', name: 'Minh', password: '123' },
  { id: 'KT_YEN', name: 'Yến', password: '123' },
];

const INITIAL_STORES = [
  { id: 'CH_PHUOCLONG', name: 'Cửa hàng Phước Long', accountantId: 'KT_SANG', password: '123' },
  { id: 'CH_PHUSON', name: 'Cửa hàng Phú Sơn', accountantId: 'KT_MINH', password: '123' },
  { id: 'CH_BOMBO', name: 'Cửa hàng BomBo', accountantId: 'KT_YEN', password: '123' },
];

// --- COMPONENT TÌM KIẾM ---
const ProductSearch = ({ onSelect, products }: { onSelect: (p: Product) => void, products: Product[] }) => {
  const [queryVal, setQueryVal] = useState('');
  const [results, setResults] = useState<Product[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: any) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) setIsOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearch = (e: any) => {
    const value = e.target.value;
    setQueryVal(value);
    if (value.length > 0) {
      const filtered = products.filter((p) => 
        p.name.toLowerCase().includes(value.toLowerCase()) || p.id.toLowerCase().includes(value.toLowerCase())
      );
      setResults(filtered.slice(0, 15));
      setIsOpen(true);
    } else setIsOpen(false);
  };

  const handleSelect = (product: Product) => {
    onSelect(product);
    setQueryVal('');
    setIsOpen(false);
  };

  return (
    <div ref={wrapperRef} className="relative w-full">
      <div className="relative">
        <input
          type="text"
          className="w-full p-3 pl-10 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-500 outline-none"
          placeholder="Tìm mã hàng hoặc tên vật tư..."
          value={queryVal}
          onChange={handleSearch}
          onClick={() => queryVal.length > 0 && setIsOpen(true)}
        />
        <Search className="absolute left-3 top-3.5 text-gray-400 w-5 h-5" />
      </div>
      {isOpen && results.length > 0 && (
        <ul className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-60 overflow-auto">
          {results.map((product) => (
            <li key={product.id} onClick={() => handleSelect(product)} className="p-3 hover:bg-green-50 cursor-pointer border-b border-gray-100">
              <div className="font-medium text-gray-800">{product.name}</div>
              <div className="text-xs text-gray-500 font-mono mt-1">Mã: {product.id}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default function App() {
  const [role, setRole] = useState('KHO'); 
  const [toastMsg, setToastMsg] = useState('');
  const [user, setUser] = useState<any>(null);
  const [isDBReady, setIsDBReady] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [accountants, setAccountants] = useState<Accountant[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [systemPwd, setSystemPwd] = useState('Manhaa123@');

  const [isMappingAuth, setIsMappingAuth] = useState(false);
  const [inputPwd, setInputPwd] = useState('');
  const [showChangePwd, setShowChangePwd] = useState(false);
  const [newPwdInput, setNewPwdInput] = useState('');

  const [myStoreId, setMyStoreId] = useState('');
  const [myAccId, setMyAccId] = useState('');
  const [isStoreAuth, setIsStoreAuth] = useState(false);
  const [storePwdInput, setStorePwdInput] = useState('');
  const [isAccAuth, setIsAccAuth] = useState(false);
  const [accPwdInput, setAccPwdInput] = useState('');
  const [isSupplyAuth, setIsSupplyAuth] = useState(false);
  const [supplyPwdInput, setSupplyPwdInput] = useState('');

  const [newProdId, setNewProdId] = useState('');
  const [newProdName, setNewProdName] = useState('');
  const fileImportRef = useRef<HTMLInputElement>(null);
  const [currentItems, setCurrentItems] = useState<ReceiptItem[]>([]);
  const [generalNote, setGeneralNote] = useState('');

  const [newAccId, setNewAccId] = useState('');
  const [newAccName, setNewAccName] = useState('');
  const [newAccPwd, setNewAccPwd] = useState('');
  const [newStoreId, setNewStoreId] = useState('');
  const [newStoreName, setNewStoreName] = useState('');
  const [newStoreAccId, setNewStoreAccId] = useState('');
  const [newStorePwd, setNewStorePwd] = useState('');

  const [filterStore, setFilterStore] = useState('');
  const [filterAcc, setFilterAcc] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');

  useEffect(() => {
    signInAnonymously(auth).catch(err => console.error("Lỗi Auth:", err));
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;

    const unsubP = onSnapshot(getPublicCol('products'), (s) => {
      setProducts(s.docs.map(d => ({ id: d.id, ...d.data() })) as Product[]);
    });

    const unsubR = onSnapshot(getPublicCol('receipts'), (s) => {
      const l = s.docs.map(d => ({ id: d.id, ...d.data() })) as Receipt[];
      l.sort((a, b) => b.id.localeCompare(a.id));
      setReceipts(l);
    });

    const unsubS = onSnapshot(getPublicCol('stores'), (s) => {
      setStores(s.docs.map(d => ({ id: d.id, ...d.data() })) as Store[]);
    });

    const unsubA = onSnapshot(getPublicCol('accountants'), (s) => {
      setAccountants(s.docs.map(d => ({ id: d.id, ...d.data() })) as Accountant[]);
    });

    const unsubSys = onSnapshot(getPublicDoc('system', 'config'), (s) => {
      if (s.exists()) setSystemPwd(s.data().adminPassword);
    });

    setIsDBReady(true);
    return () => { unsubP(); unsubR(); unsubS(); unsubA(); unsubSys(); };
  }, [user]);

  useEffect(() => { if (!myStoreId && stores.length > 0) setMyStoreId(stores[0].id); }, [stores]);
  useEffect(() => { if (!myAccId && accountants.length > 0) setMyAccId(accountants[0].id); }, [accountants]);

  const showToast = (msg: string) => { setToastMsg(msg); setTimeout(() => setToastMsg(''), 4000); };

  const handleInitDatabase = async () => {
    if (!user) return;
    setIsSyncing(true);
    try {
      const batch = writeBatch(db);
      INITIAL_ACCOUNTANTS.forEach(a => batch.set(getPublicDoc('accountants', a.id), a));
      INITIAL_STORES.forEach(s => batch.set(getPublicDoc('stores', s.id), s));
      await batch.commit();
      showToast("Khởi tạo Database thành công!");
    } catch (e: any) { alert(e.message); }
    setIsSyncing(false);
  };

  const handleLoginMapping = () => {
    if (inputPwd === systemPwd) { setIsMappingAuth(true); setInputPwd(''); } 
    else alert('Sai mật khẩu!');
  };

  const handleAddProduct = async () => {
    if (!user || !newProdId || !newProdName) return;
    await setDoc(getPublicDoc('products', newProdId.toUpperCase()), { id: newProdId.toUpperCase(), name: newProdName });
    setNewProdId(''); setNewProdName('');
    showToast('Đã thêm sản phẩm');
  };

  const handleImportCSV = (e: any) => {
    const file = e.target.files[0];
    if (!file || !user) return;
    setIsSyncing(true);
    const reader = new FileReader();
    reader.onload = async (evt: any) => {
      const text = evt.target.result;
      const rows = text.split('\n');
      const imported: any[] = [];
      for (let i = 1; i < rows.length; i++) {
        const cols = rows[i].split(',');
        if (cols.length >= 2) {
          const id = cols[0].trim().replace(/^"|"$/g, '').toUpperCase();
          const name = cols[1].trim().replace(/^"|"$/g, '');
          if (id && name) imported.push({ id, name });
        }
      }
      if (imported.length > 0) {
        const batch = writeBatch(db);
        imported.forEach(p => batch.set(getPublicDoc('products', p.id), p));
        await batch.commit();
        showToast(`Đã nhập ${imported.length} mã hàng!`);
      }
      setIsSyncing(false);
    };
    reader.readAsText(file);
  };

  const handleSubmitReceipt = async () => {
    if (!user || currentItems.length === 0) return;
    const newId = `PNH-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;
    const store = stores.find(s => s.id === myStoreId);
    if (!store) return;
    const data = {
      id: newId, date: new Date().toLocaleString('vi-VN'), creator: store.name,
      storeId: store.id, accountantId: store.accountantId, items: currentItems,
      status: 'NEW', accNotes: '', generalNote, erpId: '', costs: { transport: 0, handling: 0 }
    };
    await setDoc(getPublicDoc('receipts', newId), data);
    setCurrentItems([]); setGeneralNote('');
    showToast(`Đã gửi phiếu ${newId}`);
  };

  const handleUpdateReceiptStatus = async (receiptId: string, newStatus: string, erpId: string, accNotes: string) => {
    if (!user) return;
    await updateDoc(getPublicDoc('receipts', receiptId), { status: newStatus, erpId: erpId || '', accNotes: accNotes || '' });
    showToast('Đã cập nhật phiếu');
  };

  const handleSendInvoice = async (receiptId: string, selectedFile: any) => {
    if (!user || !selectedFile) return;
    setIsSyncing(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64data = reader.result;
      await updateDoc(getPublicDoc('receipts', receiptId), { status: 'INVOICE_PROVIDED', invoice: { name: selectedFile.name, url: base64data } });
      showToast(`Đã đính kèm hóa đơn`);
      setIsSyncing(false);
    };
    reader.readAsDataURL(selectedFile);
  };

  if (!isDBReady) return <div className="flex h-screen items-center justify-center font-bold text-gray-500 bg-gray-50"><RefreshCw className="w-6 h-6 animate-spin mr-2" /> Kết nối Database...</div>;

  return (
    <div className="min-h-screen bg-gray-100 font-sans pb-10">
      {toastMsg && (
        <div className="fixed bottom-4 right-4 left-4 md:left-auto bg-gray-800 text-white px-6 py-3 rounded-xl shadow-xl z-50 animate-bounce flex items-center gap-2">
          <Database className="w-5 h-5 text-green-400" /> {toastMsg}
        </div>
      )}

      <header className="bg-green-800 text-white shadow-md sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <h1 className="text-lg font-bold flex items-center gap-2"><Package className="w-6 h-6" /> KN-Logistics</h1>
          <div className="flex overflow-x-auto hide-scrollbar bg-green-900 rounded-lg p-1 space-x-1">
            {['KHO', 'KETOAN', 'CUNGUNG', 'TRACKING', 'ADMIN', 'MAPPING'].map(r => (
              <button key={r} className={`px-3 py-1.5 rounded-md text-xs font-bold transition-all whitespace-nowrap ${role === r ? 'bg-white text-green-900 shadow' : 'text-green-100 hover:text-white'}`} onClick={() => setRole(r)}>
                {r === 'ADMIN' ? 'DANH MỤC' : r === 'TRACKING' ? 'THEO DÕI' : r === 'MAPPING' ? 'PHÂN BỔ' : r === 'CUNGUNG' ? 'HÓA ĐƠN' : r === 'KHO' ? 'CỬA HÀNG' : 'KẾ TOÁN'}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-2 py-6">
        {accountants.length === 0 && (
          <div className="bg-red-50 p-6 rounded-xl border border-red-200 text-center mb-6">
            <h3 className="text-red-800 font-bold mb-2">Hệ thống chưa có dữ liệu</h3>
            <button onClick={handleInitDatabase} disabled={isSyncing} className="bg-red-600 text-white px-6 py-2 rounded-lg font-bold">Khởi tạo ngay</button>
          </div>
        )}

        {role === 'KHO' && (
          <div className="max-w-2xl mx-auto bg-white p-6 rounded-xl shadow">
            {!isStoreAuth ? (
              <div className="text-center py-6">
                <h2 className="text-xl font-bold mb-4">Nhập hàng</h2>
                <select className="w-full p-3 border rounded-lg mb-4" value={myStoreId} onChange={e => setMyStoreId(e.target.value)}>
                  {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <input type="password" placeholder="Mật khẩu cửa hàng" className="w-full p-3 border rounded-lg mb-4 text-center outline-none" value={storePwdInput} onChange={e => setStorePwdInput(e.target.value)} />
                <button onClick={() => { const s = stores.find(x => x.id === myStoreId); if (s && s.password === storePwdInput) setIsStoreAuth(true); else alert('Sai mật khẩu!'); }} className="w-full py-3 bg-blue-600 text-white rounded-lg font-bold">Đăng nhập</button>
              </div>
            ) : (
              <div>
                <div className="flex justify-between items-center mb-6 p-4 bg-blue-50 rounded-lg border border-blue-100">
                  <span className="font-bold text-blue-800">{stores.find(s => s.id === myStoreId)?.name}</span>
                  <button onClick={() => setIsStoreAuth(false)} className="text-red-500 text-sm font-bold flex items-center gap-1"><Lock className="w-4 h-4"/> Thoát</button>
                </div>
                <ProductSearch products={products} onSelect={(p: Product) => setCurrentItems([...currentItems, { product: p, quantity: 1, note: '' }])} />
                <div className="space-y-4 mt-6">
                  {currentItems.map((item, idx) => (
                    <div key={idx} className="p-4 bg-gray-50 rounded-xl border flex flex-col gap-3">
                      <div className="flex justify-between font-bold text-gray-800">
                        <span>{item.product.name}</span>
                        <button onClick={() => setCurrentItems(currentItems.filter((_, i) => i !== idx))}><Trash2 className="w-5 h-5 text-red-400"/></button>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="flex items-center border rounded bg-white overflow-hidden">
                          <button onClick={() => { const n = [...currentItems]; n[idx].quantity = Math.max(1, n[idx].quantity - 1); setCurrentItems(n); }} className="px-3 py-1 bg-gray-100">-</button>
                          <span className="w-10 text-center font-bold">{item.quantity}</span>
                          <button onClick={() => { const n = [...currentItems]; n[idx].quantity += 1; setCurrentItems(n); }} className="px-3 py-1 bg-gray-100">+</button>
                        </div>
                        <input type="text" placeholder="Ghi chú hàng..." className="flex-1 p-2 border rounded" value={item.note} onChange={e => { const n = [...currentItems]; n[idx].note = e.target.value; setCurrentItems(n); }} />
                      </div>
                    </div>
                  ))}
                </div>
                {currentItems.length > 0 && (
                  <div className="mt-6 space-y-4">
                    <textarea placeholder="Ghi chú chung..." className="w-full p-3 border rounded h-24" value={generalNote} onChange={e => setGeneralNote(e.target.value)} />
                    <button onClick={handleSubmitReceipt} className="w-full py-4 bg-green-600 text-white rounded-xl font-bold flex justify-center gap-2"><ArrowRight /> Gửi phiếu</button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {role === 'KETOAN' && (
          <div className="max-w-4xl mx-auto">
            {!isAccAuth ? (
              <div className="max-w-md mx-auto py-10 text-center bg-white rounded-xl shadow p-8 mt-4 border">
                <FileText className="mx-auto mb-4 text-green-600 w-12 h-12" />
                <h2 className="text-2xl font-bold mb-6">Xử lý nhập hàng</h2>
                <select className="w-full p-3 border rounded-lg mb-4" value={myAccId} onChange={e => setMyAccId(e.target.value)}>
                  {accountants.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <input type="password" placeholder="Mật khẩu" className="w-full p-3 border rounded-lg mb-4 text-center" value={accPwdInput} onChange={e => setAccPwdInput(e.target.value)} />
                <button onClick={() => { const a = accountants.find(x => x.id === myAccId); if (a && a.password === accPwdInput) setIsAccAuth(true); else alert('Sai mật khẩu!'); }} className="w-full py-3 bg-green-600 text-white rounded-lg font-bold">Vào làm việc</button>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex justify-between items-center bg-white p-4 rounded-xl shadow border">
                  <h2 className="text-xl font-bold">Cửa sổ Kế toán - {accountants.find(a => a.id === myAccId)?.name}</h2>
                  <button onClick={() => setIsAccAuth(false)} className="text-red-500 font-bold">Thoát</button>
                </div>
                {receipts.filter(r => r.accountantId === myAccId && r.status !== 'COMPLETED').map(r => (
                  <div key={r.id} className="bg-white p-6 rounded-xl shadow border-l-4 border-orange-400">
                    <div className="flex justify-between mb-4">
                       <span className="font-bold text-gray-900">{r.id} - {r.creator}</span>
                       <span className={`px-2 py-1 rounded text-xs font-bold ${STATUSES[r.status]?.color || 'bg-gray-100'}`}>{STATUSES[r.status]?.label || 'Lỗi'}</span>
                    </div>
                    {r.invoice && <div className="mb-4 text-sm bg-green-50 p-2 rounded border border-green-200 flex gap-2"><Paperclip className="w-4 h-4" /> <a href={r.invoice.url} download={r.invoice.name} className="underline font-bold text-green-700">{r.invoice.name}</a></div>}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <select className="w-full p-2 border rounded" value={r.status} onChange={e => handleUpdateReceiptStatus(r.id, e.target.value, r.erpId, r.accNotes)}>
                        {Object.values(STATUSES).map((s: any) => <option key={s.id} value={s.id}>{s.label}</option>)}
                      </select>
                      <input type="text" className="w-full p-2 border rounded" placeholder="Mã phiếu ERP" value={r.erpId} onChange={e => handleUpdateReceiptStatus(r.id, r.status, e.target.value, r.accNotes)} />
                      <textarea className="md:col-span-2 w-full p-2 border rounded h-16" placeholder="Ghi chú..." value={r.accNotes} onChange={e => handleUpdateReceiptStatus(r.id, r.status, r.erpId, e.target.value)} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {role === 'CUNGUNG' && (
          <div className="max-w-4xl mx-auto">
            {!isSupplyAuth ? (
              <div className="max-w-md mx-auto py-10 text-center bg-white rounded-xl shadow p-8 mt-4 border">
                 <FileUp className="mx-auto mb-4 text-blue-500 w-12 h-12" />
                 <h2 className="text-2xl font-bold mb-6">Hóa đơn đầu vào</h2>
                 <input type="password" placeholder="Mật khẩu" className="w-full p-3 border rounded-lg text-center" value={supplyPwdInput} onChange={e => setSupplyPwdInput(e.target.value)} />
                 <button onClick={() => supplyPwdInput === '123' ? setIsSupplyAuth(true) : alert('Sai pass!')} className="w-full py-3 mt-4 bg-blue-600 text-white rounded-lg font-bold">Đăng nhập</button>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex justify-between items-center bg-white p-4 rounded-xl shadow border">
                   <h2 className="text-xl font-bold">Phiếu chờ hóa đơn</h2>
                   <button onClick={() => setIsSupplyAuth(false)} className="text-red-500 font-bold">Thoát</button>
                </div>
                {receipts.filter(r => r.status === 'WAITING_INVOICE').map(r => (
                  <div key={r.id} className="bg-white p-6 rounded-xl shadow border">
                    <div className="flex justify-between mb-4"><span className="font-bold">{r.id}</span> <span className="text-sm">{r.creator}</span></div>
                    <input type="file" className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:bg-blue-600 file:text-white" onChange={(e: any) => handleSendInvoice(r.id, e.target.files[0])} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {role === 'TRACKING' && (
          <div className="bg-white p-6 rounded-xl shadow border">
            <div className="flex flex-col md:flex-row justify-between items-center mb-6 gap-4 border-b pb-4">
              <h2 className="text-xl font-bold">Sổ Theo Dõi Toàn Hệ Thống</h2>
              <button onClick={() => {
                  let csv = "\uFEFFMã Phiếu,Cửa Hàng,Thời Gian,Trạng Thái,Mã ERP\n";
                  receipts.forEach(r => csv += `${r.id},${r.creator},${r.date},${STATUSES[r.status]?.label || 'NEW'},${r.erpId || ''}\n`);
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                  const url = window.URL.createObjectURL(blob);
                  const a = document.createElement('a'); a.href = url; a.download = `Bao_cao_KN.csv`; a.click();
                }} className="bg-green-600 text-white px-4 py-2 rounded-lg font-bold flex items-center gap-2"><Download className="w-4 h-4"/> Xuất Excel</button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6 bg-gray-50 p-4 rounded-lg">
              <select className="p-2 border rounded" value={filterStore} onChange={e => setFilterStore(e.target.value)}><option value="">Tất cả cửa hàng</option>{stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <select className="p-2 border rounded" value={filterAcc} onChange={e => setFilterAcc(e.target.value)}><option value="">Tất cả kế toán</option>{accountants.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
              <input type="date" className="p-2 border rounded" value={filterStartDate} onChange={e => setFilterStartDate(e.target.value)} />
              <input type="date" className="p-2 border rounded" value={filterEndDate} onChange={e => setFilterEndDate(e.target.value)} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead><tr className="bg-gray-100 uppercase text-xs font-bold"><th className="p-3">Mã phiếu</th><th className="p-3">Cửa hàng</th><th className="p-3">Thời gian</th><th className="p-3">Trạng thái</th><th className="p-3">ERP</th></tr></thead>
                <tbody className="divide-y">
                  {receipts.filter(r => (!filterStore || r.storeId === filterStore) && (!filterAcc || r.accountantId === filterAcc)).map(r => (
                    <tr key={r.id} className="hover:bg-gray-50 transition-colors">
                      <td className="p-3 font-mono font-bold text-blue-700">{r.id}</td>
                      <td className="p-3 font-medium">{r.creator}</td>
                      <td className="p-3 text-gray-500">{r.date}</td>
                      <td className="p-3"><span className={`px-2 py-1 rounded text-[10px] font-bold ${STATUSES[r.status]?.color || 'bg-gray-100'}`}>{STATUSES[r.status]?.label || 'NEW'}</span></td>
                      <td className="p-3 text-green-700 font-bold">{r.erpId || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {role === 'ADMIN' && (
          <div className="max-w-3xl mx-auto bg-white p-6 rounded-xl shadow border">
            <h2 className="text-xl font-bold mb-6 flex items-center gap-2"><Settings className="text-gray-400" /> Quản lý Sản phẩm</h2>
            <div className="flex flex-col md:flex-row gap-4 mb-6 bg-gray-50 p-4 rounded-lg">
              <div className="flex-1 space-y-2">
                <p className="text-xs font-bold text-gray-500 uppercase">Thêm thủ công</p>
                <div className="flex gap-2">
                  <input type="text" placeholder="Mã hàng" className="w-28 p-2.5 border rounded uppercase" value={newProdId} onChange={e => setNewProdId(e.target.value)} />
                  <input type="text" placeholder="Tên hàng" className="flex-1 p-2.5 border rounded" value={newProdName} onChange={e => setNewProdName(e.target.value)} />
                  <button onClick={handleAddProduct} className="bg-green-600 text-white px-4 rounded font-bold"><Plus/></button>
                </div>
              </div>
              <div className="md:border-l md:pl-4 space-y-2">
                <p className="text-xs font-bold text-gray-500 uppercase">Import Excel</p>
                <input type="file" accept=".csv" className="hidden" ref={fileImportRef} onChange={handleImportCSV} />
                <button onClick={() => fileImportRef.current?.click()} disabled={isSyncing} className="bg-blue-600 text-white px-4 py-2.5 rounded font-bold flex gap-2"><Upload className="w-4 h-4"/> Chọn file CSV</button>
              </div>
            </div>
            <div className="max-h-96 overflow-auto divide-y border rounded">
              {products.map(p => (
                <div key={p.id} className="p-3 flex justify-between items-center hover:bg-gray-50">
                  <span className="font-medium text-gray-800"><span className="font-mono text-xs bg-blue-50 px-2 py-1 rounded mr-3">{p.id}</span> {p.name}</span>
                  <button onClick={() => deleteDoc(getPublicDoc('products', p.id))} className="text-red-300 hover:text-red-500"><Trash2 className="w-5 h-5"/></button>
                </div>
              ))}
            </div>
          </div>
        )}
        
        {role === 'MAPPING' && (
          <div className="max-w-4xl mx-auto">
            {!isMappingAuth ? (
              <div className="max-w-md mx-auto bg-white p-8 rounded-2xl shadow-xl text-center border mt-10">
                <Lock className="mx-auto mb-4 text-red-500 w-12 h-12" />
                <h2 className="text-2xl font-bold mb-6">Quản trị hệ thống</h2>
                <input type="password" placeholder="Mật khẩu Admin" className="w-full p-3 border rounded-lg mb-4 text-center outline-none" value={inputPwd} onChange={e => setInputPwd(e.target.value)} />
                <button onClick={handleLoginMapping} className="w-full py-3 bg-red-600 text-white rounded-lg font-bold">Mở Khóa</button>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex justify-between items-center bg-white p-4 rounded-xl shadow border">
                   <div className="flex items-center gap-2 text-green-600 font-bold"><Unlock className="w-5 h-5"/> Chế độ Admin</div>
                   <button onClick={() => setIsMappingAuth(false)} className="text-red-500 font-bold flex items-center gap-1 hover:underline"><Lock className="w-4 h-4"/> Khóa lại</button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}