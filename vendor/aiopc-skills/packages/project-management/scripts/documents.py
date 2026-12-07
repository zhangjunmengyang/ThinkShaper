"""Validate structured collaboration documents and compile a read-only cockpit."""
import argparse
from collections import Counter
from datetime import datetime,date
import html,json,os,re,shutil
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import quote,urlsplit
from zoneinfo import ZoneInfo

ROOT=Path(__file__).resolve().parents[1]
SCHEMA=json.loads((ROOT/'assets/document-schema.json').read_text())
GROUPS=SCHEMA['groups']
BLOCK=re.compile(r'<!-- record:(\w+):([A-Z]+-\d+) -->\s*(.*?)\s*<!-- /record -->',re.S)

def today(tz):return datetime.now(ZoneInfo(tz)).date().isoformat()
def stamp():return datetime.now().astimezone().isoformat(timespec='seconds')
def moment(s):
    if not isinstance(s,str):raise ValueError('时间必须为文字')
    d=datetime.fromisoformat(s.replace('Z','+00:00'))
    if d.tzinfo is None:raise ValueError('时间缺少时区')
    return d
def nonempty(x):return x is not None and x!='' and x!=[]
def encode(v,f):
    if v is None or v==[] or v=='':return '—'
    if isinstance(v,list):s='; '.join(v)
    elif isinstance(v,bool):s=str(v).lower()
    else:s=str(v)
    if f.get('values') and s in f['values']:s+=' · '+f['values'][s]
    return html.escape(s,quote=False).replace('|','&#124;').replace('\n','<br>')
def decode(s,f):
    s=html.unescape(s.strip().replace('<br>','\n').replace('<br/>','\n'))
    if s in ('','—'):return None
    if f['type']=='enum':return s.split(' · ',1)[0]
    if f['type'] in ('refs','list'):return [v.strip() for v in s.split(';') if v.strip()]
    if f['type']=='boolean':
        if s not in ('true','false'):raise ValueError('布尔值只允许 true/false')
        return s=='true'
    if f['type']=='integer':
        if not re.fullmatch(r'\d+',s):raise ValueError('需要非负整数')
        return int(s)
    return s
def record_markdown(kind,obj):
    g=GROUPS[kind];lines=[f'<!-- record:{kind}:{obj["id"]} -->',f'<a id="{obj["id"].lower()}"></a>',f'## {obj["id"]}', '', '| 字段 | 含义 | 值 |','|---|---|---|']
    for key,f in g['fields'].items():lines.append('| '+key+' | '+f['label']+' | '+encode(obj.get(key),f)+' |')
    return '\n'.join(lines+['<!-- /record -->',''])
def write_documents(folder,data):
    folder=Path(folder);folder.mkdir(parents=True,exist_ok=True)
    for name in SCHEMA['documents']:
        groups=[k for k,g in GROUPS.items() if g['file']==name]
        body=['# '+name[:-3],'','此页保存本主题的权威记录及必要论证。目录是默认映射，可按项目调整；字段定义和状态含义保持一致。','', '## 背景与说明','','在此保留背景、讨论、判断、原有文档链接与人工批注。结构化摘要不替代正文。','']
        for key in groups:
            body+=['# '+GROUPS[key]['label'],'']
            for obj in data.get(key,[]):body.append(record_markdown(key,obj))
            if not data.get(key):body+=['暂无记录；表示尚未录入，不代表没有相关事项。','']
        if not groups:body+=['## 约定与依据','','按项目阶段记录适用规则、指标口径或报告；引用权威事项编号，不复制维护另一套状态。','']
        (folder/name).write_text('\n'.join(body),encoding='utf-8')
def parse(folder):
    folder=Path(folder).resolve();data={k:[] for k in GROUPS};errors=[]
    # Parse only declared object blocks, including documents moved into child folders.
    for path in sorted(folder.rglob('*.md')):
        if not path.resolve().is_relative_to(folder):errors.append('文档链接超出本目录');continue
        text=path.read_text(encoding='utf-8')
        if text.count('<!-- record:')!=len(BLOCK.findall(text)):errors.append(str(path.relative_to(folder))+' 记录边界不完整')
        for kind,id,body in BLOCK.findall(text):
            if kind not in GROUPS:errors.append(id+' 未知对象类型 '+kind);continue
            obj={'id':id,'_document':path.relative_to(folder).as_posix(),'_anchor':id.lower()};seen=set()
            for line in body.splitlines():
                if not line.startswith('|'):continue
                cols=line.strip().strip('|').split('|')
                if len(cols)!=3:errors.append(id+' 表格列数不符，单元格内竖线需转为 &#124;');continue
                key=cols[0].strip()
                if key=='字段' or re.fullmatch(r'[-: ]+',key):continue
                if key not in GROUPS[kind]['fields']:errors.append(id+' 未知字段 '+key);continue
                if key in seen:errors.append(id+' 重复字段 '+key);continue
                seen.add(key)
                try:obj[key]=decode(cols[2],GROUPS[kind]['fields'][key])
                except ValueError as e:errors.append(id+' '+key+' '+str(e))
            data[kind].append(obj)
    return data,errors
def validate(data):
    errors=[];warnings=[];byid={}
    if len(data.get('project',[]))!=1:errors.append('必须有且仅有一份 project 概览记录')
    for kind,rows in data.items():
        if kind not in GROUPS:continue
        for obj in rows:
            id=obj['id'];g=GROUPS[kind]
            if id in byid:errors.append('重复编号 '+id)
            if not re.fullmatch(g['prefix']+r'-\d+',id):errors.append(id+' 编号前缀与类型不符')
            byid[id]=(kind,obj)
            for key,f in g['fields'].items():
                v=obj.get(key)
                if not nonempty(v):
                    if f['required']:errors.append(id+' 缺少 '+key)
                    continue
                try:
                    if f['type']=='enum' and v not in f['values']:raise ValueError('不在允许选项中')
                    if f['type']=='date' and (not re.fullmatch(r'\d{4}-\d{2}-\d{2}',v) or date.fromisoformat(v).isoformat()!=v):raise ValueError('需要 YYYY-MM-DD')
                    if f['type']=='datetime':moment(v)
                    if f['type']=='integer' and (type(v) is not int or v<0):raise ValueError('需要非负整数')
                    if f['type']=='boolean' and type(v) is not bool:raise ValueError('需要 true/false')
                    if f['type']=='url' and urlsplit(v).scheme not in ('http','https',''):raise ValueError('地址仅允许 http/https 或本地相对路径')
                except (ValueError,TypeError):errors.append(id+' '+key+' 格式或选项错误')
            if kind not in ('members','sources','updates'):
                if not obj.get('owner'):warnings.append(id+' 跟进人待明确')
                if not obj.get('source_ids'):warnings.append(id+' 依据来源待补')
                if not obj.get('verified_at'):warnings.append(id+' 尚无状态核验时间')
    for id,(kind,obj) in byid.items():
        for key,f in GROUPS[kind]['fields'].items():
            if not f.get('ref') or not obj.get(key):continue
            refs=obj[key] if f['type']=='refs' else [obj[key]]
            for target in refs:
                if target not in byid or (f['ref']!='*' and byid[target][0]!=f['ref']):errors.append(id+' '+key+' 失效引用 '+target)
        for a,b in [('start','end'),('baseline_start','baseline_end')]:
            if obj.get(a) and obj.get(b) and obj[a]>obj[b]:errors.append(id+' 起止日期倒置')
        def need(*keys):
            for key in keys:
                if not nonempty(obj.get(key)):errors.append(id+' 当前状态需要 '+key)
        def verified():
            need('source_ids','verified_at')
            if obj.get('certainty')!='verified':errors.append(id+' 当前状态必须有已核验依据')
        if kind=='project':
            try:ZoneInfo(obj.get('timezone',''))
            except Exception:errors.append(id+' 时区无效')
            if not obj.get('review_interval_days'):errors.append(id+' 复核周期必须大于零')
            if obj.get('health')!='unknown':need('health_reason','source_ids')
        if kind=='tasks':
            for dep in obj.get('depends_on') or []:
                previous=byid.get(dep)
                if previous and obj.get('start') and previous[1].get('end') and obj['start']<=previous[1]['end']:
                    warnings.append(id+' 与前置 '+dep+' 的 FS 日期重叠，需核实约束')
            if obj.get('blocked'):need('blocked_reason')
            if obj.get('status')=='done':
                need('evidence','completed_on');verified()
                if obj.get('blocked'):errors.append(id+' 已完成不能仍阻塞')
            elif obj.get('completed_on'):errors.append(id+' 非完成状态应清空当前完成日期，旧值留变更账')
        if kind=='artifacts' and obj.get('kind')=='daily_report':need('report_date')
        if kind=='requirements':
            if obj.get('status') in ('ready','planned','active','accepted'):need('value','acceptance')
            if obj.get('status')=='accepted':need('acceptance_evidence');verified()
            if obj.get('status')=='merged':need('merged_into')
        if kind=='milestones' and obj.get('status')=='achieved':need('evidence','actual_on');verified()
        if kind=='decisions' and obj.get('status')=='decided':need('decision','decider','decided_at','source_ids')
        if kind=='decisions' and obj.get('status') in ('proposed','pending') and obj.get('decision'):errors.append(id+' 尚未决定，推荐写入 options')
        if kind=='releases' and obj.get('status')=='released':need('release_date','evidence','approver');verified()
        if kind=='risks' and obj.get('status')=='triggered':need('issue_id')
        if kind=='issues' and obj.get('status')=='closed':need('evidence','source_ids')
        if kind=='updates':
            if obj.get('status')=='applied':need('applied_at')
            target=byid.get(obj.get('entity_id'))
            if target and obj.get('field') not in GROUPS[target[0]]['fields']:errors.append(id+' 目标字段不存在')
        if kind=='conflicts' and obj.get('status')=='resolved':need('resolution');verified()
        if kind=='lessons' and obj.get('status')=='adopted':need('result','standard_uri');verified()
        if kind=='sources' and obj.get('coverage')=='unavailable' and obj.get('processing') in ('applied','no_change'):errors.append(id+' 无法读取不能记为已处理')
    for kind,keys in [('sources',['source_key','source_revision']),('updates',['dedupe_key'])]:
        seen=set()
        for obj in data[kind]:
            key=tuple(obj.get(k) for k in keys)
            if key in seen:errors.append(obj['id']+' 重复来源版本或更新去重键')
            seen.add(key)
    for kind,key in [('tasks','depends_on'),('requirements','merged_into'),('requirements','parent_id')]:
        rows={o['id']:o for o in data[kind]};done=set();active=set()
        def visit(id):
            if id in active:errors.append(id+' 存在循环 '+key);return
            if id in done:return
            active.add(id);refs=rows[id].get(key) or [];refs=refs if isinstance(refs,list) else [refs]
            for target in refs:
                if target in rows:visit(target)
            active.remove(id);done.add(id)
        for id in rows:visit(id)
    return sorted(set(errors)),sorted(set(warnings))
def load(folder):
    data,parse_errors=parse(folder);errors,warnings=validate(data)
    return data,parse_errors+errors,warnings
def visible(data):
    hidden={o['id'] for rows in data.values() for o in rows if o.get('visibility')=='restricted'}
    # Carry source restrictions to facts, even if their local visibility was mislabelled.
    changed=True
    while changed:
        before=len(hidden)
        for rows in data.values():
            for o in rows:
                if set(o.get('source_ids') or []) & hidden or o.get('entity_id') in hidden:hidden.add(o['id'])
        changed=len(hidden)!=before
    out={k:[dict(o) for o in rows if o['id'] not in hidden] for k,rows in data.items()}
    for kind,rows in out.items():
        for obj in rows:
            for key,f in GROUPS[kind]['fields'].items():
                if f.get('ref') and obj.get(key):
                    if f['type']=='refs':obj[key]=[id for id in obj[key] if id not in hidden]
                    elif obj[key] in hidden:obj[key]=None
    return out,bool(hidden)
def projection(data,folder,output,asof):
    d,restricted=visible(data)
    if not d['project']:raise ValueError('项目概览受限，不能导出此范围的驾驶台')
    p=d['project'][0]
    if asof!=today(p['timezone']):raise ValueError('当前文档只能生成项目时区今天的驾驶台；历史状态请用当日归档')
    names={o['id']:o['title'] for o in d['members']}
    for kind,rows in d.items():
        for o in rows:
            o['_type']=kind
            o['doc_ref']=quote(os.path.relpath(Path(folder)/o['_document'],Path(output).parent),safe='/')+'#'+o['_anchor']
            for key,f in GROUPS[kind]['fields'].items():
                if f['type']=='url' and o.get(key) and not urlsplit(o[key]).scheme and not urlsplit(o[key]).netloc:
                    o[key]=quote(os.path.relpath(Path(folder)/o[key],Path(output).parent),safe='/')
            if o.get('owner'):o['owner_id']=o['owner'];o['owner']=names.get(o['owner'],o['owner'])
    p.update(name=p['title'],source_of_truth='documents',updated_at=p.get('verified_at') or '尚未核验',wip_limits={s:p[k] for s,k in [('doing','wip_doing'),('review','wip_review')] if p.get(k) is not None})
    d['project']=p;d['events']=[];d['snapshots']=[]
    for ms in d['milestones']:ms['due']=ms.get('forecast_due') or ms.get('baseline_due')
    ts=[t for t in d['tasks'] if t['status']!='cancelled'];counts=Counter(t['status'] for t in ts)
    scoped=[r for r in d['requirements'] if r['status'] in ('planned','active','accepted')]
    metrics=dict(as_of=asof,task_total=len(ts),task_done=counts['done'],task_percent=round(100*counts['done']/len(ts),1) if ts else None,requirement_scope=len(scoped),requirement_accepted=sum(r['status']=='accepted' for r in scoped),wip=sum(counts[s] for s in ('doing','review')),blocked=[t['id'] for t in ts if t.get('blocked') and t['status']!='done'],overdue=[t['id'] for t in ts if t['status']!='done' and t.get('end') and t['end']<asof],wip_exceeded=[s for s,n in p['wip_limits'].items() if counts[s]>n])
    stale=[];unverified=[]
    for kind in ('requirements','tasks','milestones','decisions','risks','issues'):
        for o in d[kind]:
            if o.get('status') in ('done','accepted','closed','cancelled','rejected','merged','superseded','withdrawn','achieved'):continue
            if not o.get('verified_at'):unverified.append(o['id'])
            elif (date.fromisoformat(asof)-moment(o['verified_at']).astimezone(ZoneInfo(p['timezone'])).date()).days>p['review_interval_days']:stale.append(o['id'])
    project_stale=not p.get('verified_at') or (date.fromisoformat(asof)-moment(p['verified_at']).astimezone(ZoneInfo(p['timezone'])).date()).days>p['review_interval_days']
    quality=dict(project_stale=project_stale,stale=stale,unverified=unverified,pending_sources=[s['id'] for s in d['sources'] if s['processing'] in ('new','partial','blocked')],partial_sources=[s['id'] for s in d['sources'] if s['coverage']!='complete'],restricted_scope=restricted,generated_at=stamp())
    labels={kind:{key:{'label':f['label'],'values':f.get('values',{})} for key,f in g['fields'].items()} for kind,g in GROUPS.items()}
    return dict(record=d,metrics=metrics,quality=quality,labels=labels,warnings=[])
EXTRA_KEYS={'hypotheses','evolution','bands','channels','goals'}
def check_extra(extra):
    # Project-specific additions the shared template knows how to show. They must already be project-visible.
    if extra is None:return None
    if not isinstance(extra,dict):raise ValueError('extra 必须是 JSON 对象')
    unknown=set(extra)-EXTRA_KEYS
    if unknown:raise ValueError('extra 有模板不认识的键：'+'、'.join(sorted(unknown)))
    for b in extra.get('bands') or []:
        if not (isinstance(b,dict) and b.get('label') and re.fullmatch(r'\d{4}-\d{2}-\d{2}',str(b.get('start'))) and re.fullmatch(r'\d{4}-\d{2}-\d{2}',str(b.get('end'))) and b['start']<=b['end']):raise ValueError('bands 每项需要 label 和 YYYY-MM-DD 的 start≤end')
    return extra
def render(folder,output,asof,extra=None,format="html"):
    extra=check_extra(extra)
    data,errors,warnings=load(folder)
    if errors:raise ValueError('\n'.join(errors))
    output=Path(output)
    if output.suffix.lower()!=f'.{format}':raise ValueError(f'输出必须是 .{format} 文件，不能覆盖文档')
    payload=projection(data,folder,output,asof)
    # Do not leak warning identifiers from restricted records.
    if not payload['quality']['restricted_scope']:payload['warnings']=warnings
    else:payload['warnings']=['当前视图范围受限；完整内容与权限请回到协作文档核对。']
    if extra:payload['extra']=extra
    if format=='json':
        contents=json.dumps(payload,ensure_ascii=False,separators=(',',':'))
    else:
        encoded=json.dumps(payload,ensure_ascii=False).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
        contents=(ROOT/'assets/dashboard.html').read_text().replace('/*PROJECT_DATA*/',encoded)
    output.parent.mkdir(parents=True,exist_ok=True)
    with NamedTemporaryFile(mode='w',encoding='utf-8',dir=output.parent,delete=False) as temp:
        try:
            temp.write(contents)
            temp.close()
            os.replace(temp.name,output)
        finally:
            Path(temp.name).unlink(missing_ok=True)
    return dict(output=str(output.resolve()),source='collaborative-documents',warnings=len(warnings))
def main():
    p=argparse.ArgumentParser(description=__doc__);s=p.add_subparsers(dest='command',required=True)
    for command in ('init','validate','render'):
        q=s.add_parser(command);q.add_argument('docs')
        if command=='init':q.add_argument('--id',required=True);q.add_argument('--name',required=True)
        if command=='render':q.add_argument('--as-of',required=True);q.add_argument('--output',required=True);q.add_argument('--format',choices=('html','json'),default='html');q.add_argument('--extra',help='可选 JSON 文件：假设、认知演进、已知日历窗口、采集渠道')
    args=p.parse_args()
    try:
        if args.command=='init':
            folder=Path(args.docs)
            if folder.exists() and any(folder.iterdir()):raise ValueError('目录已有内容，不覆盖。已有项目先做文档映射。')
            if not re.fullmatch(r'PRJ-\d+',args.id):raise ValueError('项目编号使用 PRJ-数字')
            record=dict(id=args.id,title=args.name,goal='待明确',phase='planning',mode='lean',health='unknown',timezone='Asia/Shanghai',review_interval_days=7,certainty='unknown',visibility='project')
            write_documents(folder,{'project':[record]})
            result=dict(path=str(folder.resolve()),documents=len(SCHEMA['documents']))
        elif args.command=='validate':
            _,errors,warnings=load(args.docs);print(json.dumps(dict(errors=errors,warnings=warnings),ensure_ascii=False,indent=2));return bool(errors)
        else:result=render(args.docs,args.output,args.as_of,json.loads(Path(args.extra).read_text(encoding='utf-8')) if args.extra else None,args.format)
        print(json.dumps(result,ensure_ascii=False,indent=2));return 0
    except (ValueError,OSError,TypeError,KeyError) as e:print(json.dumps({'error':str(e)},ensure_ascii=False));return 1

if __name__=='__main__':raise SystemExit(main())
