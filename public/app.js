const { useState, useEffect } = React;

function App(){
  const [token, setToken] = useState(localStorage.getItem('token'));
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('user')||'null'));
  const [view, setView] = useState('home');
  const [trains, setTrains] = useState([]);
  const [search, setSearch] = useState({source:'Mumbai',destination:'Delhi',date:'2025-12-01'});
  const [bookPassengers, setBookPassengers] = useState([{name:'',age:18,gender:'M',berth_pref:''}]);
  const [bookTrain, setBookTrain] = useState(null);

  useEffect(()=>{
    if(token){
      fetch('/api/profile',{headers:{'x-auth-token':token}}).then(r=>r.json()).then(j=>{ if(j.user) setUser(j.user); });
    }
  },[token]);

  function saveAuth(t,u){ localStorage.setItem('token',t); localStorage.setItem('user',JSON.stringify(u)); setToken(t); setUser(u); }
  // after successful auth navigate to search page
  function saveAuthAndGo(t,u){ saveAuth(t,u); setView('search'); }

  function logout(){ localStorage.removeItem('token'); localStorage.removeItem('user'); setToken(null); setUser(null); setView('home'); }

  return (<div className="app">
    <header>
      <h2>IRCTC Booking Sim</h2>
      <div className="nav">
        {user ? <span className="small">Hello {user.name}</span> : <span className="small">Not signed in</span>}
        {user ? <button className="btn" onClick={logout}>Logout</button> : <button className="btn primary" onClick={()=>setView('login')}>Login / Signup</button>}
        <button className="btn" onClick={()=>setView('search')}>Search Trains</button>
        <button className="btn" onClick={()=>setView('passengers')}>Passenger Master</button>
      </div>
    </header>

    {view==='home' && <Home />}
    {view==='login' && <Auth onAuth={saveAuthAndGo} onCancel={()=>setView('home')} />}
    {view==='search' && <Search token={token} onSelect={(t)=>{setBookTrain(t); setView('book')}}/>}
    {view==='book' && <Book token={token} train={bookTrain} passengers={bookPassengers} setPassengers={setBookPassengers} onDone={()=>setView('search')} />}
    {view==='passengers' && <PassengerMaster token={token} />}

  </div>);
}

function Home(){
  return (<div>
    <h3>Quick Start</h3>
    <p className="small">Use Login to create an account. Then search trains and book. Admin route available to add trains: POST /api/admin/addTrain</p>
  </div>);
}

function Auth({onAuth}){
  const [mode,setMode]=useState('login');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [name,setName]=useState('');

  function submit(e){ e.preventDefault(); const url = mode==='login'?'/api/login':'/api/signup';
    fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password,name})}).then(r=>r.json()).then(j=>{ if(j.token) onAuth(j.token,j.user); else alert(j.error||'Failed'); });
  }

  return (<form onSubmit={submit}>
    {mode==='signup' && <div><input placeholder="Name" value={name} onChange={e=>setName(e.target.value)} /></div>}
    <div><input placeholder="Email" value={email} onChange={e=>setEmail(e.target.value)} /></div>
    <div><input placeholder="Password" type="password" value={password} onChange={e=>setPassword(e.target.value)} /></div>
    <div>
      <button className="btn primary">{mode==='login'?'Login':'Signup'}</button>
      <button type="button" className="btn ghost" onClick={()=>setMode(mode==='login'?'signup':'login')}>{mode==='login'?'Switch to Signup':'Switch to Login'}</button>
    </div>
  </form>);
}

function Search({token,onSelect}){
  const [source,setSource]=useState('Mumbai');
  const [destination,setDestination]=useState('Delhi');
  const [date,setDate]=useState('2025-12-01');
  const [results,setResults]=useState([]);

  function doSearch(){
    fetch(`/api/searchTrains?source=${encodeURIComponent(source)}&destination=${encodeURIComponent(destination)}&date=${encodeURIComponent(date)}`).then(r=>r.json()).then(j=>setResults(j));
  }

  useEffect(()=>{doSearch()},[]);

  return (<div>
    <div className="row">
      <input className="col" value={source} onChange={e=>setSource(e.target.value)} />
      <input className="col" value={destination} onChange={e=>setDestination(e.target.value)} />
      <input value={date} onChange={e=>setDate(e.target.value)} />
      <button className="btn primary" onClick={doSearch}>Search</button>
    </div>
    <div>
      {results.map(t=> (
        <div className="train" key={t.id}>
          <div className="meta"><strong>{t.name}</strong><div className="small">{t.source} → {t.destination} | date: {t.date} | seats: {t.seats}</div></div>
          <div className="small">Classes: {t.classes.join(', ')}</div>
          <div className="availability">{(t.availability||[]).map(a=> <div className="chip" key={a.class_name+':'+a.quota}>{a.class_name} / {a.quota}: {a.seats_available}</div>)}</div>
          <div style={{marginTop:8}}><button className="btn primary" onClick={()=>onSelect(t)}>Book</button></div>
        </div>
      ))}
    </div>
  </div>);
}

function Book({token,train,passengers,setPassengers,onDone}){
  const [amount,setAmount]=useState(100);
  const [className,setClassName] = useState('');
  const [quota,setQuota] = useState('');

  useEffect(()=>{
    if (!train) return;
    // set defaults from availability or classes
    if (train.availability && train.availability.length>0) {
      setClassName(train.availability[0].class_name);
      setQuota(train.availability[0].quota);
    } else {
      setClassName((train.classes && train.classes[0])||'');
      setQuota((train.quota && train.quota[0])||'');
    }
  },[train]);

  function updatePassenger(idx,field,value){ const copy = [...passengers]; copy[idx] = {...copy[idx],[field]:value}; setPassengers(copy); }
  function addPassenger(){ setPassengers([...passengers,{name:'',age:18,gender:'M',berth_pref:''}]); }
  function submit(){
    if(!token){ alert('Please login'); return; }
    if(!className || !quota){ alert('Select class and quota'); return; }
    fetch('/api/book',{method:'POST',headers:{'content-type':'application/json','x-auth-token':token},body:JSON.stringify({train_id:train.id,passengers,amount,className,quota})}).then(r=>r.json()).then(j=>{ if(j.bookingId){ alert('Booked: '+j.bookingId); onDone(); } else alert(j.error||'Booking failed'); });
  }

  if(!train) return <div>No train selected</div>;

  return (<div>
    <h3>Book: {train.name}</h3>
    {passengers.map((p,i)=> (
      <div key={i} className="row" style={{marginBottom:6}}>
        <input placeholder="Name" value={p.name} onChange={e=>updatePassenger(i,'name',e.target.value)} />
        <input placeholder="Age" value={p.age} onChange={e=>updatePassenger(i,'age',e.target.value)} />
        <select value={p.gender} onChange={e=>updatePassenger(i,'gender',e.target.value)}><option>M</option><option>F</option></select>
        <input placeholder="Berth pref" value={p.berth_pref} onChange={e=>updatePassenger(i,'berth_pref',e.target.value)} />
      </div>
    ))}
    <div style={{marginTop:8}}>
      <label className="small">Class: </label>
      <select value={className} onChange={e=>setClassName(e.target.value)}>
        {(train.classes||[]).map(c=> <option key={c} value={c}>{c}</option>)}
      </select>
      <label className="small" style={{marginLeft:8}}>Quota: </label>
      <select value={quota} onChange={e=>setQuota(e.target.value)}>
        {(train.quota||[]).map(q=> <option key={q} value={q}>{q}</option>)}
      </select>
      <div className="small">Available: {(() => {
        const a = (train.availability||[]).find(x=>x.class_name===className && x.quota===quota);
        return a ? a.seats_available : 'N/A';
      })()}</div>
    </div>
    <div><button className="btn" onClick={addPassenger}>Add Passenger</button></div>
    <div style={{marginTop:8}}>Amount: <input value={amount} onChange={e=>setAmount(e.target.value)} /></div>
    <div style={{marginTop:8}}><button className="btn primary" onClick={submit}>Pay & Confirm</button></div>
  </div>);
}

function PassengerMaster({token}){
  const [list,setList]=useState([]);
  const [name,setName]=useState('');
  const [age,setAge]=useState(25);
  const [gender,setGender]=useState('M');
  const [berth,setBerth]=useState('Lower');

  useEffect(()=>{ if(token) fetch('/api/passengerMaster',{headers:{'x-auth-token':token}}).then(r=>r.json()).then(j=>setList(j)); },[token]);

  function add(){ fetch('/api/passengerMaster',{method:'POST',headers:{'content-type':'application/json','x-auth-token':token},body:JSON.stringify({name,age,gender,berth_pref:berth})}).then(r=>r.json()).then(()=>{
    return fetch('/api/passengerMaster',{headers:{'x-auth-token':token}}).then(r=>r.json()).then(j=>setList(j));
  }); }

  return (<div>
    <h3>Passenger Master</h3>
    <div className="row">
      <input value={name} placeholder="Name" onChange={e=>setName(e.target.value)} />
      <input value={age} placeholder="Age" onChange={e=>setAge(e.target.value)} />
      <select value={gender} onChange={e=>setGender(e.target.value)}><option>M</option><option>F</option></select>
      <input placeholder="Berth pref" value={berth} onChange={e=>setBerth(e.target.value)} />
      <button className="btn primary" onClick={add}>Save</button>
    </div>
    <div>
      {list.map(p=> (<div key={p.id} className="train">{p.name} — {p.age} — {p.gender} — {p.berth_pref}</div>))}
    </div>
  </div>);
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
