import { useState, useEffect } from 'react';
import { Shield, CheckCircle, AlertCircle, Key, User, Award, Copy, ExternalLink, Plus, Loader2 } from 'lucide-react';

const cryptoUtils = {
  async generateKeyPair() {
    const keyPair = await window.crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    );
    const pubRaw = await window.crypto.subtle.exportKey('spki', keyPair.publicKey);
    const privRaw = await window.crypto.subtle.exportKey('pkcs8', keyPair.privateKey);
    return {
      publicKey: btoa(String.fromCharCode(...new Uint8Array(pubRaw))),
      privateKey: btoa(String.fromCharCode(...new Uint8Array(privRaw))),
      keyPair
    };
  },
  async importPrivateKey(b64) {
    const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    return window.crypto.subtle.importKey('pkcs8', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  },
  async importPublicKey(b64) {
    const raw = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    return window.crypto.subtle.importKey('spki', raw, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  },
  async sign(msg, privKey) {
    const enc = new TextEncoder().encode(msg);
    const sig = await window.crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privKey, enc);
    return btoa(String.fromCharCode(...new Uint8Array(sig)));
  },
  async verify(msg, sig, pubKey) {
    try {
      const enc = new TextEncoder().encode(msg);
      const sigRaw = Uint8Array.from(atob(sig), c => c.charCodeAt(0));
      return window.crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, sigRaw, enc);
    } catch { return false; }
  }
};

export default function App() {
  const [tab, setTab] = useState('portfolio');
  const [keys, setKeys] = useState(null);
  const [keyPair, setKeyPair] = useState(null);
  const [attestations, setAttestations] = useState([]);
  const [form, setForm] = useState({ skill: '', task: '', dev: '', verName: '', verTitle: '' });
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyResult, setVerifyResult] = useState(null);
  const [copied, setCopied] = useState('');
  const [loading, setLoading] = useState({ keys: false, sign: false, verify: false });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const savedAtts = localStorage.getItem('skillchain:attestations');
        if (savedAtts) setAttestations(JSON.parse(savedAtts));
        const savedKeys = localStorage.getItem('skillchain:keys');
        if (savedKeys) {
          const k = JSON.parse(savedKeys);
          setKeys(k);
          const priv = await cryptoUtils.importPrivateKey(k.privateKey);
          const pub = await cryptoUtils.importPublicKey(k.publicKey);
          setKeyPair({ privateKey: priv, publicKey: pub });
        }
      } catch (e) { console.error('Load error:', e); }
      setReady(true);
    };
    load();
  }, []);

  useEffect(() => {
    if (ready) localStorage.setItem('skillchain:attestations', JSON.stringify(attestations));
  }, [attestations, ready]);

  const copy = (txt, id) => {
    navigator.clipboard.writeText(txt);
    setCopied(id);
    setTimeout(() => setCopied(''), 2000);
  };

  const genKeys = async () => {
    setLoading(l => ({ ...l, keys: true }));
    try {
      const res = await cryptoUtils.generateKeyPair();
      const k = { publicKey: res.publicKey, privateKey: res.privateKey };
      setKeys(k);
      setKeyPair(res.keyPair);
      localStorage.setItem('skillchain:keys', JSON.stringify(k));
    } catch (e) { console.error('Keygen error:', e); }
    setLoading(l => ({ ...l, keys: false }));
  };

  const createAttestation = async () => {
    if (!keyPair || !form.skill || !form.task) return;
    setLoading(l => ({ ...l, sign: true }));
    try {
      const att = {
        version: '1.0',
        skill: form.skill,
        task: form.task,
        developer: form.dev || 'Anonymous',
        verifier: { name: form.verName || 'Anonymous', title: form.verTitle || 'Peer Reviewer' },
        issuedAt: new Date().toISOString(),
        algorithm: 'ECDSA-P256-SHA256'
      };
      const sig = await cryptoUtils.sign(JSON.stringify(att), keyPair.privateKey);
      const full = { attestation: att, signature: sig, publicKey: keys.publicKey };
      setAttestations(prev => [{
        id: Date.now().toString(), ...att, signature: sig,
        publicKey: keys.publicKey, exportable: JSON.stringify(full, null, 2)
      }, ...prev]);
      setForm({ skill: '', task: '', dev: '', verName: '', verTitle: '' });
    } catch (e) { console.error('Sign error:', e); }
    setLoading(l => ({ ...l, sign: false }));
  };

  const verifyAttestation = async () => {
    setLoading(l => ({ ...l, verify: true }));
    setVerifyResult(null);
    try {
      const data = JSON.parse(verifyInput);
      if (!data.attestation || !data.signature || !data.publicKey) {
        setVerifyResult({ valid: false, error: 'Missing fields: attestation, signature, or publicKey' });
      } else {
        const pub = await cryptoUtils.importPublicKey(data.publicKey);
        const valid = await cryptoUtils.verify(JSON.stringify(data.attestation), data.signature, pub);
        setVerifyResult(valid 
          ? { valid: true, data: data.attestation }
          : { valid: false, error: 'Invalid signature - data may be tampered' });
      }
    } catch (e) { setVerifyResult({ valid: false, error: e.message }); }
    setLoading(l => ({ ...l, verify: false }));
  };

  const deleteAtt = id => setAttestations(prev => prev.filter(a => a.id !== id));

  const Tab = ({ id, icon: Icon, label }) => (
    <button onClick={() => setTab(id)}
      className={`flex items-center gap-2 px-4 py-2 rounded-lg transition ${tab === id ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:bg-gray-800'}`}>
      <Icon size={18} /><span className="hidden sm:inline">{label}</span>
    </button>
  );

  const Input = ({ label, val, set, ph, area }) => (
    <div>
      <label className="block text-sm text-gray-400 mb-1">{label}</label>
      {area ? (
        <textarea value={val} onChange={e => set(e.target.value)} placeholder={ph} rows={3}
          className="w-full bg-gray-950 border border-gray-700 rounded-lg px-4 py-2 focus:border-indigo-500 outline-none resize-none" />
      ) : (
        <input value={val} onChange={e => set(e.target.value)} placeholder={ph}
          className="w-full bg-gray-950 border border-gray-700 rounded-lg px-4 py-2 focus:border-indigo-500 outline-none" />
      )}
    </div>
  );

  if (!ready) return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center">
      <Loader2 className="animate-spin text-indigo-500" size={32} />
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 p-4 sm:p-6">
      <div className="max-w-4xl mx-auto">
        <header className="text-center mb-8">
          <div className="flex items-center justify-center gap-3 mb-2">
            <Shield className="text-indigo-500" size={32} />
            <h1 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-indigo-400 to-purple-400 bg-clip-text text-transparent">
              SkillChain
            </h1>
          </div>
          <p className="text-gray-400 text-sm">Cryptographically verified skill attestations</p>
        </header>

        <nav className="flex justify-center gap-2 mb-8 flex-wrap">
          <Tab id="portfolio" icon={Award} label="Portfolio" />
          <Tab id="create" icon={Plus} label="Create" />
          <Tab id="verify" icon={CheckCircle} label="Verify" />
          <Tab id="keys" icon={Key} label="Keys" />
        </nav>

        {tab === 'portfolio' && (
          <div className="space-y-4">
            {attestations.length === 0 ? (
              <div className="text-center py-12 text-gray-500">
                <Award size={48} className="mx-auto mb-4 opacity-50" />
                <p>No attestations yet</p>
              </div>
            ) : attestations.map(a => (
              <div key={a.id} className="bg-gray-900 rounded-xl p-5 border border-gray-800">
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <h3 className="font-semibold text-lg">{a.skill}</h3>
                    <p className="text-gray-400 text-sm mt-1">{a.task}</p>
                  </div>
                  <div className="flex gap-2">
                    <span className="text-xs px-2 py-1 rounded-full bg-green-500/20 text-green-400 flex items-center gap-1">
                      <CheckCircle size={12} /> Verified
                    </span>
                    <button onClick={() => deleteAtt(a.id)} className="text-gray-600 hover:text-red-400">×</button>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-sm text-gray-400 mb-3">
                  <User size={14} />
                  <span>{a.verifier.name} • {a.verifier.title}</span>
                </div>
                <div className="bg-gray-950 rounded p-3 mb-3">
                  <p className="text-gray-500 text-xs mb-1">Signature</p>
                  <code className="text-xs text-gray-400 break-all">{a.signature.slice(0, 50)}...</code>
                </div>
                <button onClick={() => copy(a.exportable, a.id)} className="text-xs text-indigo-400 flex items-center gap-1">
                  <Copy size={12} /> {copied === a.id ? 'Copied!' : 'Export JSON'}
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'create' && (
          <div className="bg-gray-900 rounded-xl p-6 border border-gray-800">
            {!keys ? (
              <div className="text-center py-8">
                <Key className="mx-auto text-gray-600 mb-4" size={48} />
                <p className="text-gray-400 mb-4">Generate keys first</p>
                <button onClick={() => setTab('keys')} className="px-4 py-2 bg-indigo-600 rounded-lg">Go to Keys</button>
              </div>
            ) : (
              <div className="space-y-4">
                <Input label="Skill *" val={form.skill} set={v => setForm({...form, skill: v})} ph="e.g., React Hooks" />
                <Input label="Task *" val={form.task} set={v => setForm({...form, task: v})} ph="What was done..." area />
                <div className="grid grid-cols-2 gap-4">
                  <Input label="Developer" val={form.dev} set={v => setForm({...form, dev: v})} ph="Your name" />
                  <Input label="Verifier" val={form.verName} set={v => setForm({...form, verName: v})} ph="Verifier name" />
                </div>
                <Input label="Verifier Title" val={form.verTitle} set={v => setForm({...form, verTitle: v})} ph="e.g., Senior Dev @ Co" />
                <button onClick={createAttestation} disabled={!form.skill || !form.task || loading.sign}
                  className="w-full py-3 bg-indigo-600 rounded-lg disabled:opacity-50 flex items-center justify-center gap-2">
                  {loading.sign ? <><Loader2 size={18} className="animate-spin" /> Signing...</> : 'Create Attestation'}
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'verify' && (
          <div className="bg-gray-900 rounded-xl p-6 border border-gray-800">
            <p className="text-gray-400 text-sm mb-4">Paste attestation JSON to verify</p>
            <textarea value={verifyInput} onChange={e => setVerifyInput(e.target.value)} rows={6}
              placeholder='{"attestation": {...}, "signature": "...", "publicKey": "..."}'
              className="w-full bg-gray-950 border border-gray-700 rounded-lg p-3 font-mono text-sm outline-none mb-4" />
            <button onClick={verifyAttestation} disabled={!verifyInput || loading.verify}
              className="w-full py-3 bg-indigo-600 rounded-lg disabled:opacity-50 flex items-center justify-center gap-2">
              {loading.verify ? <><Loader2 size={18} className="animate-spin" /> Verifying...</> : 'Verify'}
            </button>
            {verifyResult && (
              <div className={`mt-4 p-4 rounded-lg ${verifyResult.valid ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
                <p className={verifyResult.valid ? 'text-green-400' : 'text-red-400'}>
                  {verifyResult.valid ? '✓ Valid Signature' : '✗ ' + verifyResult.error}
                </p>
                {verifyResult.data && (
                  <div className="text-sm text-gray-300 mt-2">
                    <p>Skill: {verifyResult.data.skill}</p>
                    <p>By: {verifyResult.data.verifier?.name}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'keys' && (
          <div className="bg-gray-900 rounded-xl p-6 border border-gray-800">
            <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-4 mb-6 text-sm text-yellow-200">
              Share your public key on GitHub/LinkedIn. Keep private key secret.
            </div>
            <button onClick={genKeys} disabled={loading.keys}
              className="w-full py-3 bg-indigo-600 rounded-lg disabled:opacity-50 flex items-center justify-center gap-2 mb-6">
              {loading.keys ? <><Loader2 size={18} className="animate-spin" /> Generating...</> : 'Generate Keys'}
            </button>
            {keys && (
              <div className="space-y-4">
                <div className="bg-gray-950 rounded-lg p-4">
                  <div className="flex justify-between mb-2">
                    <span className="text-sm text-green-400 flex items-center gap-1"><ExternalLink size={14} /> Public Key</span>
                    <button onClick={() => copy(keys.publicKey, 'pub')} className="text-indigo-400 text-sm">
                      {copied === 'pub' ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <code className="text-xs text-gray-400 break-all">{keys.publicKey}</code>
                </div>
                <div className="bg-gray-950 rounded-lg p-4 border border-red-500/30">
                  <div className="flex justify-between mb-2">
                    <span className="text-sm text-red-400 flex items-center gap-1"><AlertCircle size={14} /> Private Key</span>
                    <button onClick={() => copy(keys.privateKey, 'priv')} className="text-indigo-400 text-sm">
                      {copied === 'priv' ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <code className="text-xs text-gray-400 break-all">{keys.privateKey}</code>
                </div>
              </div>
            )}
          </div>
        )}

        <footer className="mt-12 text-center text-gray-600 text-xs">
          <p>ECDSA P-256 • SHA-256 • Web Crypto API</p>
        </footer>
      </div>
    </div>
  );
}