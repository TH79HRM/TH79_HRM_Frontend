import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {useNavigate,useParams} from 'react-router-dom';
import {ArrowLeft,ChevronDown,ChevronRight,FileText,SquarePen,UploadCloud} from 'lucide-react';
import {api} from '../lib/api';
import {Loading,Toast} from '../components/ui';
import {entityId,entityKey,employeeRouteId} from '../lib/format';
import {useAuth} from '../hooks/useAuth';
import {isValidDate,isValidEmail,isValidNumber,isValidPhone} from '../lib/validation';

const initial={
  employee_code:'',full_name:'',gender:'unknown',date_of_birth:'',professional_qualification:'',identity_number:'',
  permanent_address:'',current_address:'',phone:'',email:'',social_insurance_number:'',social_insurance_status:'unknown',
  join_date:'',probation_end_date:'',recruitment_decision_no:'',employment_status:'probation',branch_id:'',department_id:'',position_id:'',contract_status_id:'',
  bank_account_number:'',bank_name:'',tax_dependents:0,note:'',
  base_salary:0,probation_salary:0,insurance_salary:0,lunch_allowance:0,fuel_allowance:0,phone_allowance:0,attendance_allowance:0,other_allowance:0,salary_effective_from:''
};

export default function EmployeeForm(){
  const {id}=useParams();
  const edit=Boolean(id);
  const nav=useNavigate();
  const {has}=useAuth();
  const [look,setLook]=useState(null);
  const [form,setForm]=useState(initial);
  const [files,setFiles]=useState({});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [toast,setToast]=useState(null);
  const [tab,setTab]=useState('work');
  const [openAcc,setOpenAcc]=useState({personal:true,bank:false,docs:false});

  useEffect(()=>{
    let active=true;
    const invalid=edit&&(!id||id==='undefined'||id==='null');
    if(invalid){setError('Liên kết hồ sơ không hợp lệ.');return()=>{active=false};}
    const jobs=[api('/employees/lookups')];
    if(edit)jobs.push(api(`/employees/${encodeURIComponent(id)}`));
    Promise.all(jobs).then(([l,r])=>{
      if(!active)return;
      setLook(l);
      if(r){
        const salary=(r.salaryProfiles||[])[0]||{};
        const emp=normalize(r.employee);
        const validContractStatus=(l?.contractStatuses||[]).some(s=>String(s.id)===String(emp.contract_status_id));
        if(!validContractStatus)emp.contract_status_id='';
        setForm({...initial,...emp,...normalizeSalary(salary)});
      }
    }).catch(e=>active&&setError(e.message));
    return()=>{active=false};
  },[id,edit]);

  useEffect(()=>{
    if(!toast)return;
    const timer=setTimeout(()=>setToast(null),3600);
    return()=>clearTimeout(timer);
  },[toast]);

  const requiredDocs=useMemo(()=>((look?.documentTypes||[]).filter(x=>x.is_required===1||x.is_required===true)).slice(0,4),[look]);
  if(!look&&!error)return <Loading/>;
  const set=(k,v)=>setForm(f=>({...f,[k]:v}));
  const notify=(message,tone='success')=>setToast({message,tone,key:Date.now()});
  const toggleAcc=k=>setOpenAcc(prev=>({...prev,[k]:!prev[k]}));

  const chooseDocument=(docId,event)=>{
    const file=event.target.files?.[0]||null;
    if(file&&file.size>10*1024*1024){setError('Mỗi tệp hồ sơ không được vượt quá 10 MB.');event.target.value='';return}
    const validType=file&&(['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type)||/\.(pdf|png|jpe?g|webp)$/i.test(file.name));
    if(file&&!validType){
      setError('Chỉ hỗ trợ tệp PDF, PNG, JPG/JPEG hoặc WEBP.');event.target.value='';return
    }
    setError('');
    setFiles(current=>({...current,[docId]:file}));
  };

  const uploadDocuments=async employeeId=>{
    const selected=Object.entries(files).filter(([,file])=>file);
    if(!selected.length)return 0;
    notify(`Đang tải ${selected.length} hồ sơ lên Cloudinary...`);
    let uploaded=0;
    for(const [typeId,file] of selected){
      const fd=new FormData();
      fd.append('employee_id',employeeId);
      fd.append('document_type_id',typeId);
      fd.append('file',file);
      await api('/documents/upload',{method:'POST',body:fd});
      uploaded++;
    }
    notify(`Đã tải ${uploaded} hồ sơ lên Cloudinary thành công.`);
    return uploaded;
  };

  const submit=async e=>{
    e.preventDefault();
    const validationError=validateEmployeeForm(form,has('payroll.manage'));
    if(validationError){
      setError(validationError);
      if(/Họ và tên|Email|Số điện thoại|CMND\/CCCD|Số BHXH|Ngày sinh/.test(validationError)){
        setTab('personal');
        setOpenAcc(prev=>({...prev,personal:true}));
      }else if(/ngân hàng|phụ thuộc/.test(validationError)){
        setTab('personal');
        setOpenAcc(prev=>({...prev,bank:true}));
      }else if(/lương|phụ cấp/i.test(validationError)&&has('payroll.manage')){
        setTab('salary');
      }else if(/Mã nhân viên|nhận việc|thử việc/.test(validationError)){
        setTab('work');
      }
      return;
    }
    setBusy(true);setError('');
    try{
      let employeeId=id;
      let routeId=id;
      if(edit){
        const r=await api(`/employees/${encodeURIComponent(id)}`,{method:'PUT',body:JSON.stringify(form)});
        routeId=employeeRouteId(r)||id;
      }else{
        const r=await api('/employees',{method:'POST',body:JSON.stringify(form)});
        employeeId=entityId(r)||r?.id;
        routeId=employeeRouteId(r)||employeeId;
        if(!employeeId)throw new Error('Đã tạo hồ sơ nhưng API không trả về mã định danh.');
      }
      if(has('document.upload'))await uploadDocuments(employeeId);
      notify(edit?'Đã cập nhật hồ sơ nhân viên.':'Đã tạo nhân viên mới.');
      setTimeout(()=>nav(`/employees/${encodeURIComponent(routeId)}`),350);
    }catch(e){setError(e.message);notify(e.message||'Không thể lưu hồ sơ.','error')}finally{setBusy(false)}
  };

  const options=(rows,labelKey,prefix)=>(rows||[]).map((x,i)=>{
    const oid=entityId(x);
    return <option key={entityKey(x,`${prefix}-${i}`)} value={oid||''}>{x[labelKey]}</option>;
  });

  return <div className="emp-sheet-page">
    {toast&&<Toast key={toast.key} message={toast.message} tone={toast.tone} onClose={()=>setToast(null)}/>}

    <div className="emp-sheet-topbar">
      <button type="button" className="btn ghost small" onClick={()=>nav('/employees')}><ArrowLeft size={15}/> Quay lại</button>
      <div className="emp-sheet-title-wrap">
        <h1>{edit?'CHỈNH SỬA THÔNG TIN NHÂN VIÊN':'THÊM NHÂN VIÊN MỚI'}</h1>
        <p>{edit?`${form.full_name||'Nhân viên'} · ${form.employee_code||'Chưa có mã'}`:'Điền thông tin nhân sự, lương và hồ sơ đính kèm.'}</p>
      </div>
      <div className="emp-sheet-actions"/>
    </div>

    <div
      className="emp-seg-tabs"
      role="tablist"
      aria-label="Phân mục hồ sơ nhân viên"
      style={{
        display:'inline-flex',alignItems:'center',justifyContent:'flex-start',
        flexWrap:'nowrap',maxWidth:'100%',overflowX:'auto',gap:4,padding:4,
        borderRadius:12,background:'var(--surface2)',border:'1px solid var(--border)',margin:'0 auto'
      }}
    >
      {[
        ['work','Thông tin làm việc'],
        ['personal','Thông tin nhân viên'],
        ...(has('payroll.manage')?[['salary','Lương & Phụ cấp']]:[])
      ].map(([key,label])=>{
        const active=tab===key;
        return <button
          key={key}
          type="button"
          role="tab"
          aria-selected={active}
          className={active?'active':''}
          style={{
            minHeight:38,padding:'0 18px',borderRadius:8,
            border:`1px solid ${active?'var(--border)':'transparent'}`,
            background:active?'var(--surface)':'transparent',
            color:active?'var(--primary)':'var(--muted)',
            fontWeight:active?700:600,fontSize:13,
            whiteSpace:'nowrap',flexShrink:0,
            boxShadow:active?'0 1px 3px rgba(15,23,42,.08)':'none'
          }}
          onClick={()=>setTab(key)}
        >{label}</button>;
      })}
    </div>

    <form className="emp-sheet-body card" onSubmit={submit}>
      {error&&<div className="form-error" style={{marginBottom:14}}>{error}</div>}

      {tab==='work'&&<div className="emp-acc-panel">
        <div className="emp-acc-head static">
          <SquarePen size={17}/>
          <strong>Thông tin làm việc</strong>
        </div>
        <div className="emp-hform">
          <FormRow label="Mã NV / Trạng thái:">
            <div className="emp-hrow-pair">
              <input maxLength="30" value={form.employee_code} onChange={e=>set('employee_code',e.target.value)} placeholder="Tự sinh nếu để trống"/>
              <select value={form.employment_status} onChange={e=>set('employment_status',e.target.value)}>
                <option value="probation">Nhân viên thử việc</option>
                <option value="active">Nhân viên chính thức</option>
                <option value="on_leave">Nghỉ phép</option>
                <option value="resigned">Đã nghỉ việc</option>
                <option value="inactive">Ngưng hoạt động</option>
              </select>
            </div>
          </FormRow>
          <FormRow label="Chi nhánh / Phòng ban:">
            <div className="emp-hrow-pair">
              <select value={form.branch_id||''} onChange={e=>set('branch_id',e.target.value)}><option value="">-- Chi nhánh --</option>{options(look?.branches,'branch_name','branch')}</select>
              <select value={form.department_id||''} onChange={e=>set('department_id',e.target.value)}><option value="">-- Phòng ban --</option>{options(look?.departments,'department_name','department')}</select>
            </div>
          </FormRow>
          <FormRow label="Chức vụ / QĐ tuyển dụng:">
            <div className="emp-hrow-pair">
              <select value={form.position_id||''} onChange={e=>set('position_id',e.target.value)}><option value="">-- Chức vụ --</option>{options(look?.positions,'position_name','position')}</select>
              <input value={form.recruitment_decision_no||''} onChange={e=>set('recruitment_decision_no',e.target.value)} placeholder="Số quyết định tuyển dụng"/>
            </div>
          </FormRow>
          <FormRow label="Ngày nhận việc / Hết thử việc:">
            <div className="emp-hrow-pair">
              <input type="date" value={form.join_date||''} onChange={e=>set('join_date',e.target.value)}/>
              <input type="date" value={form.probation_end_date||''} onChange={e=>set('probation_end_date',e.target.value)}/>
            </div>
          </FormRow>
          <FormRow label="Ghi chú nội bộ:">
            <textarea rows={3} value={form.note||''} onChange={e=>set('note',e.target.value)} placeholder="Ghi chú nội bộ..."/>
          </FormRow>
        </div>
      </div>}

      {tab==='personal'&&<>
        <div className="emp-acc-panel">
          <button type="button" className="emp-acc-head" onClick={()=>toggleAcc('personal')}>
            <SquarePen size={17}/>
            <strong>Thông tin cá nhân</strong>
            <span className="emp-req-note">(*): Bắt buộc điền thông tin!</span>
            {openAcc.personal?<ChevronDown size={17}/>:<ChevronRight size={17}/>}
          </button>
          {openAcc.personal&&<div className="emp-hform">
            <FormRow label="Mã nhân viên:">
              <input className="emp-muted-input" maxLength="30" value={form.employee_code} onChange={e=>set('employee_code',e.target.value)} placeholder="Tự sinh nếu để trống"/>
            </FormRow>
            <FormRow label="Họ và tên nhân viên:" required>
              <input required minLength="2" maxLength="120" value={form.full_name} onChange={e=>set('full_name',e.target.value)} placeholder="Phạm Quang Huy"/>
            </FormRow>
            <FormRow label="Số CCCD / Trình độ:">
              <div className="emp-hrow-pair">
                <input inputMode="numeric" maxLength="12" value={form.identity_number||''} onChange={e=>set('identity_number',e.target.value)} placeholder="Số CCCD"/>
                <input value={form.professional_qualification||''} onChange={e=>set('professional_qualification',e.target.value)} placeholder="Trình độ chuyên môn"/>
              </div>
            </FormRow>
            <FormRow label="Ngày sinh / Giới tính:">
              <div className="emp-hrow-pair">
                <input type="date" value={form.date_of_birth||''} onChange={e=>set('date_of_birth',e.target.value)}/>
                <select value={form.gender} onChange={e=>set('gender',e.target.value)}>
                  <option value="unknown">Chưa cập nhật</option>
                  <option value="male">Nam</option>
                  <option value="female">Nữ</option>
                  <option value="other">Khác</option>
                </select>
              </div>
            </FormRow>
            <FormRow label="Thường trú:">
              <input maxLength="500" value={form.permanent_address||''} onChange={e=>set('permanent_address',e.target.value)} placeholder="Địa chỉ thường trú"/>
            </FormRow>
            <FormRow label="Nơi ở hiện tại:">
              <input maxLength="500" value={form.current_address||''} onChange={e=>set('current_address',e.target.value)} placeholder="Số nhà, tên đường, phường/xã..."/>
            </FormRow>
            <FormRow label="SĐT / Mail:">
              <div className="emp-hrow-pair">
                <input type="tel" maxLength="20" value={form.phone||''} onChange={e=>set('phone',e.target.value.replace(/[^\d+\s.-]/g,''))} placeholder="Số điện thoại"/>
                <input type="email" maxLength="254" value={form.email||''} onChange={e=>set('email',e.target.value)} placeholder="Mail"/>
              </div>
            </FormRow>
            <FormRow label="Số BHXH / Tình trạng:">
              <div className="emp-hrow-pair">
                <input inputMode="numeric" maxLength="10" value={form.social_insurance_number||''} onChange={e=>set('social_insurance_number',e.target.value)} placeholder="MS BHXH"/>
                <select value={form.social_insurance_status} onChange={e=>set('social_insurance_status',e.target.value)}>
                  <option value="unknown">Chưa xác định</option>
                  <option value="has_number">Đã có mã</option>
                  <option value="not_yet">Chưa có mã</option>
                  <option value="external_company">Đóng công ty khác</option>
                </select>
              </div>
            </FormRow>
          </div>}
        </div>

        <div className="emp-acc-panel">
          <button type="button" className="emp-acc-head" onClick={()=>toggleAcc('bank')}>
            <SquarePen size={17}/>
            <strong>Thông tin ngân hàng</strong>
            {openAcc.bank?<ChevronDown size={17}/>:<ChevronRight size={17}/>}
          </button>
          {openAcc.bank&&<div className="emp-hform">
            <FormRow label="Số tài khoản / Ngân hàng:">
              <div className="emp-hrow-pair">
                <input inputMode="numeric" maxLength="30" value={form.bank_account_number||''} onChange={e=>set('bank_account_number',e.target.value)} placeholder="Số tài khoản nhận lương"/>
                <input value={form.bank_name||''} onChange={e=>set('bank_name',e.target.value)} placeholder="Ngân hàng (VD: VCB, MB, OCB...)"/>
              </div>
            </FormRow>
            <FormRow label="Số người phụ thuộc:">
              <input type="number" min="0" step="1" value={form.tax_dependents||0} onChange={e=>set('tax_dependents',e.target.value)}/>
            </FormRow>
          </div>}
        </div>

        {has('document.upload')&&<div className="emp-acc-panel" id="employee-document-upload">
          <button type="button" className="emp-acc-head" onClick={()=>toggleAcc('docs')}>
            <SquarePen size={17}/>
            <strong>Thông tin hồ sơ</strong>
            {openAcc.docs?<ChevronDown size={17}/>:<ChevronRight size={17}/>}
          </button>
          {openAcc.docs&&<div className="document-upload-grid" style={{paddingTop:12}}>
            {requiredDocs.map((doc,i)=>{
              const docId=entityId(doc)||doc.id||i+1;
              const file=files[docId];
              return <label className={`document-upload-card ${file?'selected':''}`} key={entityKey(doc,`doc-${i}`)}>
                <div className="document-upload-head"><span><FileText/></span><div><strong>{doc.document_name}</strong><small>{file?file.name:'Chưa có hồ sơ'}</small></div><em>{file?'Đã chọn':'Còn thiếu'}</em></div>
                <div className="document-drop"><UploadCloud/><span><strong>{file?'Đổi file':'Bấm để chọn PDF / ảnh scan'}</strong><small>{file?`${Math.round(file.size/1024)} KB`:'PDF, PNG, JPG, WEBP'}</small></span></div>
                <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" hidden onChange={e=>chooseDocument(docId,e)}/>
              </label>;
            })}
            {!requiredDocs.length&&<div className="empty">Chưa cấu hình loại hồ sơ bắt buộc.</div>}
          </div>}
        </div>}
      </>}

      {tab==='salary'&&has('payroll.manage')&&<div className="emp-acc-panel">
        <div className="emp-acc-head static">
          <SquarePen size={17}/>
          <strong>Lương &amp; phụ cấp</strong>
        </div>
        <div className="emp-hform">
          <FormRow label="Lương chính thức / Thử việc:">
            <div className="emp-hrow-pair">
              <MoneyInput value={form.base_salary} onChange={v=>set('base_salary',v)} placeholder="Lương chính thức"/>
              <MoneyInput value={form.probation_salary} onChange={v=>set('probation_salary',v)} placeholder="Lương thử việc"/>
            </div>
          </FormRow>
          <FormRow label="Lương đóng BH / Hiệu lực từ:">
            <div className="emp-hrow-pair">
              <MoneyInput value={form.insurance_salary} onChange={v=>set('insurance_salary',v)} placeholder="Lương đóng bảo hiểm"/>
              <input type="date" value={form.salary_effective_from||form.join_date||''} onChange={e=>set('salary_effective_from',e.target.value)}/>
            </div>
          </FormRow>
          <FormRow label="Phụ cấp ăn trưa / Xăng xe:">
            <div className="emp-hrow-pair">
              <MoneyInput value={form.lunch_allowance} onChange={v=>set('lunch_allowance',v)} placeholder="Ăn trưa"/>
              <MoneyInput value={form.fuel_allowance} onChange={v=>set('fuel_allowance',v)} placeholder="Xăng xe"/>
            </div>
          </FormRow>
          <FormRow label="Phụ cấp ĐT / Chuyên cần:">
            <div className="emp-hrow-pair">
              <MoneyInput value={form.phone_allowance} onChange={v=>set('phone_allowance',v)} placeholder="Điện thoại"/>
              <MoneyInput value={form.attendance_allowance} onChange={v=>set('attendance_allowance',v)} placeholder="Chuyên cần"/>
            </div>
          </FormRow>
          <FormRow label="Phụ cấp khác:">
            <MoneyInput value={form.other_allowance} onChange={v=>set('other_allowance',v)} placeholder="Phụ cấp khác"/>
          </FormRow>
        </div>
      </div>}

      <div className="emp-sheet-footer">
        <button type="button" className="btn ghost" onClick={()=>nav(-1)}>Hủy</button>
        <button type="submit" className="btn emp-done-btn" disabled={busy||Boolean(error&&!look)}>{busy?'Đang lưu...':'Hoàn tất'}</button>
      </div>
    </form>
  </div>;
}

function FormRow({label,required,children}){
  return <div className="emp-hrow">
    <div className="emp-hlabel">{required&&<span className="emp-req-star">*</span>}{label}</div>
    <div className="emp-hfield">{children}</div>
  </div>;
}
function moneyDigits(value){
  return String(value??'').replace(/\D/g,'').replace(/^0+(?=\d)/,'');
}
function formatGroupedMoney(value){
  const raw=String(value??'').trim();
  const neg=/^[−-]/.test(raw);
  const digits=moneyDigits(raw);
  if(!digits||Number(digits)===0)return neg?'-':'';
  const grouped=digits.replace(/\B(?=(\d{3})+(?!\d))/g,'.');
  return neg?`-${grouped}`:grouped;
}
function MoneyInput({value,onChange,placeholder='0'}){
  const inputRef=useRef(null);
  const caretDigits=useRef(null);
  const [focused,setFocused]=useState(false);
  const [display,setDisplay]=useState(()=>formatGroupedMoney(value));
  const lastValue=useRef(value);
  useEffect(()=>{
    if(Object.is(value,lastValue.current))return;
    lastValue.current=value;
    const raw=String(value??'').trim();
    const neg=/^[−-]/.test(raw);
    setDisplay(focused?(neg?`-${moneyDigits(raw)}`:(Number(value)?moneyDigits(value):'')):formatGroupedMoney(value));
  },[value,focused]);
  useLayoutEffect(()=>{
    if(caretDigits.current===null)return;
    const input=inputRef.current;
    if(input&&document.activeElement===input){
      const position=positionAfterDigits(input.value,caretDigits.current);
      input.setSelectionRange(position,position);
    }
    caretDigits.current=null;
  });
  const change=e=>{
    const el=e.target;
    const raw=el.value;
    const neg=/^[−-]/.test(raw.trim());
    const digits=moneyDigits(raw);
    const next=neg?(digits?`-${digits}`:'-'):(digits&&Number(digits)?Number(digits):'');
    lastValue.current=next;
    setDisplay(neg?`-${digits}`:digits);
    onChange(next);
  };
  const isNeg=/^[−-]/.test(String(display||'').trim());
  return <div className="money-input-wrap" style={{display:'flex',flexDirection:'column',gap:4,width:'100%'}}>
    <input
      ref={inputRef}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-invalid={isNeg}
      value={display}
      onChange={change}
      onFocus={e=>{
        const raw=e.currentTarget.value;
        const caret=e.currentTarget.selectionStart??raw.length;
        caretDigits.current=raw.slice(0,caret).replace(/\D/g,'').length;
        lastValue.current=value;
        setFocused(true);
        const valRaw=String(value??'').trim();
        const neg=/^[−-]/.test(valRaw);
        setDisplay(neg?`-${moneyDigits(valRaw)}`:(Number(value)?moneyDigits(value):''));
      }}
      onBlur={()=>{
        setFocused(false);
        setDisplay(formatGroupedMoney(value));
      }}
      placeholder={placeholder}
    />
    {isNeg&&<small role="alert" style={{color:'var(--red,#d74358)',fontSize:11,fontWeight:600}}>Không được nhập số âm.</small>}
  </div>;
}
function positionAfterDigits(value,digitCount){
  if(digitCount<=0)return 0;
  let seen=0;
  for(let index=0;index<value.length;index++){
    if(/\d/.test(value[index]))seen++;
    if(seen===digitCount)return index+1;
  }
  return value.length;
}
function normalize(e){const o={...e};for(const k of ['date_of_birth','join_date','probation_end_date'])if(o[k])o[k]=String(o[k]).slice(0,10);return o}
function normalizeSalary(s){const o={...s};if(o.effective_from)o.salary_effective_from=String(o.effective_from).slice(0,10);delete o.effective_from;return o}

function validateEmployeeForm(form,includeSalary){
  if(String(form.full_name||'').trim().length<2||String(form.full_name).trim().length>120)return 'Họ và tên phải có từ 2 đến 120 ký tự.';
  if(form.employee_code&&!/^[A-Za-z0-9._-]{2,30}$/.test(String(form.employee_code).trim()))return 'Mã nhân viên chỉ được dùng chữ, số, dấu chấm, gạch ngang hoặc gạch dưới (2–30 ký tự).';
  if(form.email&&!isValidEmail(String(form.email).trim()))return 'Email không đúng định dạng.';
  if(form.phone&&!isValidPhone(String(form.phone).trim()))return 'Số điện thoại không đúng định dạng.';
  const identity=String(form.identity_number||'').replace(/\s/g,'');
  if(identity&&!/^(?:\d{9}|\d{12})$/.test(identity))return 'CMND/CCCD phải gồm 9 hoặc 12 chữ số.';
  const socialInsurance=String(form.social_insurance_number||'').replace(/\s/g,'');
  if(socialInsurance&&!/^\d{10}$/.test(socialInsurance))return 'Số BHXH phải gồm 10 chữ số.';
  if(form.bank_account_number&&!/^\d{5,30}$/.test(String(form.bank_account_number).replace(/\s/g,'')))return 'Số tài khoản ngân hàng phải gồm 5–30 chữ số.';
  for(const [key,label] of [['date_of_birth','Ngày sinh'],['join_date','Ngày nhận việc'],['probation_end_date','Ngày kết thúc thử việc']]){
    if(form[key]&&!isValidDate(String(form[key]).slice(0,10)))return `${label} không hợp lệ.`;
  }
  if(form.date_of_birth&&String(form.date_of_birth).slice(0,10)>=new Date().toISOString().slice(0,10))return 'Ngày sinh phải nằm trong quá khứ.';
  if(form.join_date&&form.probation_end_date&&form.probation_end_date<form.join_date)return 'Ngày kết thúc thử việc phải sau hoặc bằng ngày nhận việc.';
  if(includeSalary){
    for(const key of ['base_salary','probation_salary','insurance_salary','lunch_allowance','fuel_allowance','phone_allowance','attendance_allowance','other_allowance']){
      if(form[key]!==''&&form[key]!==null&&form[key]!==undefined&&!isValidNumber(form[key],{min:0,max:1_000_000_000_000}))return 'Các khoản lương và phụ cấp phải là số không âm hợp lệ.';
    }
    if(form.salary_effective_from&&!isValidDate(String(form.salary_effective_from).slice(0,10)))return 'Ngày hiệu lực lương không hợp lệ.';
    if(form.tax_dependents!==''&&!isValidNumber(form.tax_dependents,{min:0,max:100,integer:true}))return 'Số người phụ thuộc phải là số nguyên từ 0 đến 100.';
  }
  return '';
}
