# Storycut을 조작하는 AI에게

[README](README.md)의 실행 순서를 먼저 따르세요. 목표는 사용자가 지정한 컴퓨터에서 요청한 자료로 편집을 저장하고, 사용자가 계속 편집할 수 있는 창을 열어 두는 것입니다.

## 작업 경계

- 설치 폴더마다 프로젝트 하나를 관리합니다. Git 설치본은 `git remote get-url origin`으로 출처를 확인하세요. 실행 중인 서버가 있으면 같은 폴더에서 두 번째 서버를 띄우지 마세요. 포트는 해당 프로세스의 출력에서 읽으세요.
- `work/project.json`이 있으면 기존 작업으로 취급하세요. 새 작업은 별도 설치 폴더에서 시작하세요. 기존 작업을 일괄 변경하기 전에는 저장을 마치고 서버를 종료한 뒤 `work/` 전체를 접근이 제한된 다른 로컬 폴더에 복사하세요. JSON 직접 수정, 초기화, 강제 업데이트는 피하세요.
- 원본은 읽기만 하세요. 권한이 있는 자료만 처리하고 외부 API, 클라우드 브라우저, 저장소, 공개 로그로 자료나 작업 내용을 보내지 마세요. 서버는 로그인 없는 루프백 전용입니다. 로컬 접근 권한이 없으면 필요한 권한과 실행 단계를 알리세요.
- 미리보기와 화면 제공에는 같은 컴퓨터의 브라우저가 필요합니다. Windows에서 Python 3.12와 Chrome으로 검증했습니다. 서버 실행과 아래 HTTP 호출은 Python 표준 라이브러리만으로 가능합니다.

## 자료 가져오기

1. 요청 폴더 안에서 대상 파일과 정렬 기준을 확인하세요. JPG/JPEG, PNG, WebP, MP4, M4V, MOV, WebM 중 브라우저가 읽는 파일을 사용합니다. 파일당 최대 8 GiB, 영상은 0.3~36,000초입니다. 형식이 맞지 않으면 해당 파일을 따로 보고하세요.
2. `GET /ph/events`에서 `events[].id`와 `title`을 찾으세요. 새 행사는 `POST /ph/new`에 `{"name":"여행"}`을 보내고 응답의 `id`를 씁니다. 이름은 화면 제목에도 쓰입니다. `GET /ph/list?e=행사ID`의 `items`에서 `id`, 파일명 `n`, 종류 `k`(사진 `p`, 영상 `v`), 길이 `d`를 확인하세요. 같은 이름만으로 동일 파일이라고 판단하지 마세요.
3. **권장 경로**는 브라우저에서 행사를 연 뒤 **+ 자료 올리기**로 파일을 지정하는 것입니다. 로컬 Python Playwright 동기 API를 쓴다면 이미 열린 행사에서 `page.locator("#pk-file").set_input_files(files)`를 사용하세요. `files`는 허용된 절대 파일 경로의 목록입니다. 폴더 경로를 서버에 보내 자동 색인하는 기능은 없습니다. 업로드가 병렬로 끝나므로 응답 순서에 의존하지 말고 목록을 다시 읽으세요.

브라우저가 파일의 길이와 JPEG 미리보기를 만듭니다. 같은 정보를 로컬에서 준비할 수 있을 때만 다음 프로토콜로 직접 전송하세요. 업로드한 항목은 선택 후 본편에 넣어야 합니다.

| 순서 | POST 경로 | 본문과 응답 |
| --- | --- | --- |
| 1 | `/ph/up/start` | `{e,name,size}`. `name`은 파일명만, `size`는 바이트입니다. 응답의 `u`와 `off`를 사용하세요. |
| 2 | `/ph/up/part?u=업로드ID&o=off` | `Content-Type: application/octet-stream`으로 `off` 바이트부터 최대 8,388,608바이트를 보냅니다. 응답 `off`가 `size`에 이를 때까지 이어 갑니다. |
| 3 | `/ph/up/done` | `{u,duration,thumb}`. 사진은 `duration=0`, 영상은 실제 초입니다. `thumb`는 `data:image/jpeg;base64,`로 시작하는 JPEG 데이터 URL이며 디코딩 후 3,000,000바이트 미만입니다. 응답 `item.id`를 기록하세요. |

## 편집과 저장

아래는 현재 [서버](server.py)와 [편집 화면](web/app.js)이 사용하는 내부 HTTP 규약입니다. 아래 `{e,id}` 등은 필드 이름을 줄여 쓴 표기입니다. `e`는 행사 ID, `id`는 자료 ID입니다. 실제 요청은 UTF-8 JSON으로 보냅니다. POST의 `Origin`은 출력된 주소에서 마지막 `/`를 뺀 값이며 `Content-Type`은 바이너리 조각 외에는 `application/json`입니다. 다른 탭의 조작과 API 쓰기를 겹치지 마세요.

1. **지시 확인** · `GET /api/all` 응답을 `s`로 둡니다. `s.notes.items`의 `번호·글·판·장면·시작·끝·네모`를 확인하고 현재 장면 ID와 대조하세요. 시작·끝은 작성 당시 타임라인의 초, `장면안시작·장면안끝`은 장면 안의 초입니다. 재배치 후에는 장면 ID와 영상의 `원본시작·원본끝`을 우선 확인하세요. 빠진 장면이나 모호한 지시는 추측해 반영하지 마세요. 자동 실행이나 처리 완료 표시 API는 없습니다.
2. **선택과 순서** · `POST /ph/pick`에 `{do:"add",e,id}` 또는 `{do:"del",e,id}`를 보냅니다. 고른 영상은 `{do:"set",e,id,range:[시작,끝]}`으로 원본 초를 지정합니다. `range:null`은 전체입니다. `{do:"order",e,ids}`의 `ids`는 해당 행사의 선택 ID 전체를 중복 없이 나열합니다. 응답 `pick.ev[e]`의 항목마다 `id,memo,range`가 있습니다. 선택 변경은 즉시 저장되고 `pick.rev`가 증가합니다.
3. **본편 삽입** · 최신 `GET /ph/events`의 `pick`을 `p`로 둡니다. `POST /ph/insert`에 `{e,ids,pick:p.rev,stamp:s.media.stamp,rev:s.edits.rev}`를 보냅니다. `ids`는 `p.ev[e]`에서 뽑은 ID와 순서까지 일치해야 합니다. 새 행사는 끝에 붙고 같은 행사는 기존 첫 위치에서 해당 구간 전체를 교체합니다. 빈 목록은 그 행사를 뺍니다. 본편이 `demo` 행사로만 구성된 경우 다른 행사를 넣으면 기존 구간이 빠지므로 실제 자료가 섞였는지 먼저 확인하세요.
4. **직접 편집** · 매번 최신 `GET /api/all`에서 `stamp=s.media.stamp`와 `rev=s.edits.rev`를 다시 읽으세요. 아래 두 형식 모두 `POST /ph/cut`을 사용합니다. 오류나 응답 유실 시 현재 상태부터 재조회하고 요청을 무조건 반복하지 마세요.

| 용도 | 본문과 단위 |
| --- | --- |
| 영상 트림과 구도 | `{stamp,rev,sid,source,a,z,frame}`. `sid`는 장면 ID, `source=s.media.sources[sid].id`입니다. `a,z`는 원본 시작·끝 초로 원본 범위 안에서 최소 0.3초를 남깁니다. `frame={mode:"fit",zoom:1,x:0.5,y:0.5}`는 여백 맞춤, `fill`은 화면 채우기입니다. 확대는 1~5배, 위치는 왼쪽·위 0에서 오른쪽·아래 1입니다. 구도를 유지하려면 `frame`을 생략하세요. |
| 길이·줌·순서 | `{stamp,rev,scenes,order}`. `s.edits.scenes`를 복사해 대상 ID 항목에만 변경을 병합하고 기존 `s.edits.order`를 함께 보내세요. 누락한 `order`는 기본 순서로 돌아갑니다. 순서를 바꾸려면 꺼 둔 장면까지 전체 ID를 나열합니다. `front,back`은 기본 길이에서 앞뒤로 덜어낼 초입니다. 음수는 연장입니다. 사진 기본 3초, 조정 범위 0.3~600초입니다. 예를 들어 기본 사진을 2초로 줄이려면 `front=0,back=1`을 지정하세요. `motion={a:1,b:1.2,x:0.5,y:0.5}`는 중앙 기준 100→120% 줌입니다. 배율은 1~3배, 중심은 0~1입니다. `off:true`는 숨김이며 한 장면은 남겨야 합니다. |

## 새 복제본 전용 검증 예제

실사용 중에는 실행하지 마세요. 빈 복제본에서 `python server.py`를 실행하고 아래 코드를 별도 임시 폴더의 `demo_check.py`로 저장하세요. 그 폴더의 두 번째 터미널에서 `python demo_check.py`를 실행하고 첫 터미널의 주소를 입력하세요. 예제의 영상 구간을 줄이고 사진에 줌을 넣습니다.

```python
import http.client, json, re

base = input("편집창 주소 > ").strip().rstrip("/")
if not re.fullmatch(r"http://127\.0\.0\.1:[0-9]+", base):
    raise SystemExit("실행한 서버의 루프백 주소를 확인하세요.")

def call(path, data=None):
    c = http.client.HTTPConnection("127.0.0.1", int(base.rsplit(":", 1)[1]), timeout=15)
    body = None if data is None else json.dumps(data).encode()
    c.request("GET" if body is None else "POST", path, body,
              {"Origin": base, "Content-Type": "application/json"})
    r = c.getresponse()
    result = json.loads(r.read())
    c.close()
    if r.status != 200:
        raise RuntimeError(r.status, result.get("error"))
    return result

s = call("/api/all")
p = call("/ph/events")
if (s["state"] != {"version": 1, "edits": 0, "notes": 0}
        or p["pick"]["rev"] or len(p["events"]) != 1
        or [x["id"] for x in s["project"]["scenes"]] != ["dawn", "orbit", "dusk"]
        or len(call("/ph/list?e=demo")["items"]) != 4):
    raise SystemExit("초기 예제에서만 실행하세요.")

call("/ph/cut", dict(stamp=s["media"]["stamp"], rev=s["edits"]["rev"],
     sid="orbit", source=s["media"]["sources"]["orbit"]["id"], a=0.5, z=3.5,
     frame=dict(mode="fill", zoom=1.35, x=0.5, y=0.5)))
s = call("/api/all")
ed = s["edits"]
ed["scenes"].setdefault("dawn", {})["motion"] = dict(a=1, b=1.2, x=0.5, y=0.5)
call("/ph/cut", dict(stamp=s["media"]["stamp"], rev=ed["rev"],
     scenes=ed["scenes"], order=ed["order"]))
s = call("/api/all")
cuts = s["edits"]["scenes"]
assert cuts["orbit"]["front"] == cuts["orbit"]["back"] == 0.5
assert cuts["orbit"]["frame"]["zoom"] == 1.35
assert cuts["dawn"]["motion"]["b"] == 1.2
print(s["state"])
```

예상 결과는 `{'version': 1, 'notes': 0, 'edits': 2}`입니다. 새로고침하면 사진 3초, 영상 3초, 사진 3초로 총 9초입니다. 직접 편집 두 번은 같은 판에 저장됩니다.

## 재열기와 인계

- `GET /api/all`에서 `edits.order`가 있으면 그 순서를 쓰고, 없으면 `project.scenes` 순서를 씁니다. `off`인 장면을 빼고 장면별 `dur - front - back`을 1/30초 눈금으로 반올림해 합산하세요. 누락된 보정값은 0입니다. API로 수정한 뒤 브라우저를 새로고침해 시작·경계·끝을 재생하고 구도와 소리를 확인하세요.
- `POST /api/undo`에 최신 `{stamp,rev}`를 보내면 현재 판의 마지막 직접 편집 한 건을 되돌립니다. 최대 200건입니다. 삽입과 복원은 새 판을 만들고 되돌리기 기록을 새로 시작합니다.
- `s.versions`에서 항목의 `n`을 판 번호로 사용하고 `GET /api/all?v=번호`의 `view`와 `old`를 확인하세요. 없는 번호는 최신 판을 돌려줍니다. 복원을 요청받으면 최신 `GET /api/all` 기준으로 `POST /api/restore`에 `{v:번호,stamp:s.media.stamp,rev:s.edits.rev}`를 보냅니다. 장면과 편집값만 새 판으로 복사하며 자료·선택·지시는 유지합니다. 현재 판 포함 30판까지 보관합니다.
- 재시작 검증이 필요하면 저장 결과를 확인한 뒤 직접 실행한 서버를 `Ctrl+C`로 종료하세요. 자동화 터미널이 종료 신호를 전달하지 못하면 자신이 시작한 해당 프로세스만 종료하세요. 같은 설치 폴더에서 `python server.py`를 실행하세요. 새 주소의 `/api/all`과 기존 결과를 대조하세요. 사용자에게 **현재 주소, 판, 총 길이, 반영한 지시와 미해결 항목, 로컬 백업 위치**를 알려 주세요. `work/` 안에 복사본과 지시 화면도 있으므로 비공개로 보관하세요. MP4 출력에는 별도 렌더러가 필요합니다. FFmpeg만 설치해도 이 편집기에서 바로 내보낼 수는 없습니다.
