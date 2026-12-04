# 우리의 아이디어 보드 (서버 포함 버전)

친구와 함께 **1. 아이디어 / 2. 실행 / 3. 한계**를 실시간으로 공유하고, 댓글·실행 단계·마인드맵·HTML/웹사이트 미리보기를 함께 사용할 수 있는 Node.js + Express 웹 앱입니다.

## 포함된 파일
- `server.js`: Express 백엔드 서버 (`GET/PUT /api/board` API + 정적 파일 서빙)
- `public/index.html`: 보드 프론트엔드 (서버 연결 시 3초마다 자동 실시간 동기화)
- `data/board.json`: 서버 실행 후 자동 생성되는 데이터 저장 파일
- `package.json`: 의존성 및 실행 스크립트

## 1. 내 컴퓨터에서 바로 실행하기
1. [Node.js](https://nodejs.org/) (18 이상 권장)를 설치합니다.
2. 압축을 푼 폴더에서 터미널을 열고 아래 명령어를 실행합니다.
   ```bash
   npm install
   npm start
   ```
3. 브라우저에서 `http://localhost:3000` 으로 접속하면 상단에 **🟢 서버 실시간 동기화**가 표시됩니다.

## 2. 친구와 함께 접속할 수 있게 무료 배포하기
친구가 다른 집/다른 네트워크에서 접속하려면 무료 Node.js 호스팅에 올리면 됩니다.
- **Render (추천)**: GitHub에 이 폴더를 올린 뒤 [Render](https://render.com/)에서 `New Web Service` → Build Command: `npm install`, Start Command: `npm start`로 배포
- **Railway / Fly.io**: 동일한 방식으로 Node.js 앱 배포

배포 후 생성된 `https://...` 주소를 친구에게 공유하면, 두 사람 모두 같은 서버에 접속해 실시간으로 아이디어·댓글·마인드맵·실행 단계를 함께 보고 수정할 수 있습니다.
