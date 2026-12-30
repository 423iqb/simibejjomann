# 돌벌 월드컵

https://423iqb.github.io/simibejjomann/

- `docs/`: 위 주소로 열리는 사이트. `build-pages.py`가 `online/`과 `extra/`로 만들어요
- `extra/`: 관리자 페이지에서 새로 넣은 영상과 사진
- `online/`: 온라인에 올라가 있는 월드컵 (화면, 관리자 페이지, 클립 목록, 영상)
- `report/`: 클립 제보 페이지와 제보 확인 페이지 (Firebase)
- `site/`, `admin/`, `server.js`: 컴퓨터에서 켜는 버전

`report/firestore.rules.example`의 `OWNER_EMAIL`을 제보를 볼 계정으로 바꿔 `firestore.rules`로 저장해야 규칙을 올릴 수 있어요.
