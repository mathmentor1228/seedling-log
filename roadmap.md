# 원비 특이사항 기록·수납 사유 (요청서 #46, 2026-12-28)
- [x] 학생별 원비 기록 보관함(직원 전용, 고치기·지우기 불가), 수납·청구액 변경·납부 취소 때 사유와 함께 한 번에 저장
- [x] 사유 필수: 달력 수납, 미납 수납, 납부 등록, 확인 필요 학생 지정, 이 금액으로 청구 수정, 청구 수정, 대기 청구 다시 계산, 원비 변경 반영
- [x] 원비 기록 보기: 학생 상세 탭, 수납 상세, 학생 카르테, 미납·달력 행의 메모 아이콘
- [x] 가상 학생 되돌리기 시험(권한 포함)·규칙 시험·화면 확인, 실제 기록 변경·게시 없음
- [ ] 처음 채울 여섯 명 기록과 수집기 맞추기 — Claude가 입력(2026-12-28 원장 확정)

# 신청·임시 배정 한 화면 (2026-12-22)
- [x] 날짜별 한 화면(/admin/signup-hub): 그날 선착순 시간대·정원·신청자·직접 추가, 강의실 임시 배정, 오늘 반 명단 얹기 바로가기, 자율학습·특강 신청
- [x] 메뉴 3개(선착순 수강신청·추석 자습 신청 현황·특강 신청 현황)를 '신청·임시 배정' 하나로 정리, 기존 주소·저장 내역 유지
- [x] 규칙 시험 6개, 가상 날짜 화면 확인(저장 요청은 모두 가로채 실제 기록 없음), 게시 없음
- 남은 한계: 게릴라 등록은 저장되는 기록이 아니라 그 반 '오늘 수업' 화면 안에서만 쓰이므로 바로가기로 연결

# Current task (요청서 #41 원비 하루 전 알림톡)
- [x] 발송 기록 구분·링크 결제 요청 표·자동 발송 스위치·청구 자동 생성 RPC (마이그레이션 0043, 가상 달 자체 검증)
- [x] send-tuition-dday-notice / pay-request 함수 배포, 매일 10:00 KST 발송 예약·09:30 KST 월말 청구 예약 등록
- [x] /pay-info 수강료 계좌, /pay-request 페이지, 원비 화면 스위치·발송 기록, 행정 업무 링크 결제 요청 카드, 수납 상세 안내 발송일
- [x] 현재 준비된 안내 문구·버튼을 원장에게 전달 (솔라피 등록·발송 없음)
- [x] 결제선생 청구 학생은 원장이 검색해 지정·해제할 때까지 매달 제외; 별도 원장 전용 목록, 미리보기·발송 공통 적용, 함수만 배포; 가상 시험 15개·화면 검색/제외/새로고침/해제 확인, 실제 학생 변경·발송·게시 없음
- [ ] 솔라피 양식 '수강료 납부 안내(하루 전)' 등록·검수 — 문구·중복 제외 기준 확인 후 승인 대기
- [ ] 스위치 켜기 — 양식 승인과 이코딩·웹 월 원비 불일치 정리 뒤 원장이 진행
- [ ] 실제 알림톡 1건 수신 확인 — 양식 승인 뒤 시험용 학생으로

# 교재비 정산 미납 명단 (2026-12-14)
- [x] 같은 정산 화면에서 입금 완료/미납 명단 선택, 선생님·교재 범위·마감일 적용
- [x] 미납은 읽기 전용으로 표시하고 정산 금액·기록에서 제외, 가상 규칙·화면 시험 9개 통과
- [x] 원장 계정 실제 화면에서 두 보기 전환·미납 표·정산 버튼 제외 확인, 빌드 OK·게시 없음

# 내신대비 상담명단 (2026-12-13)
- [x] 현재 고1·고2 수학 재원생만 미신청·시간 없음 명단과 학생 넣기에 표시; 기존 예약·학생 데이터 유지
- [x] 가상 입력 및 명단 화면 테스트 12개 통과, 빌드 OK; 게시 없음

# 시험지 여러 장 확인 (2026-12-13)
- [x] 사진은 전체 맞춤으로 표시, PDF는 문서 맞춤으로 표시; 같은 결과의 모든 첨부 번호·이전/다음 연결
- [x] 학생 여러 장 선택의 조용한 5장/10장 자르기 제거; 가상 규칙 시험 22개와 실제 화면 가상 3장·390px 검증
- [x] 실제 학생 점수·파일 변경, 운영 POST, 함수 배포 및 Publish 없음

# Current task (2026-11-25 학부모 출결 알림톡)
- [x] 담당 교사 대시보드에서 학생별 ‘지각’·‘등원 전’ 알림톡 문구 확인 및 발송 UI
- [x] 실제 알림톡 발송 — 템플릿 승인 완료, 자동 연결
- [x] 발송 실패 사유 표시 및 중복 발송 방지, 학부모 알림 기록 연결
- [x] 원장 계정 실제 화면에서 두 문구·받는 사람·발송 잠금 확인, 비로그인 401 및 원장 미리보기 확인, 문구 테스트 4개 통과

# Earlier task (2026-11-24 요청서 #36 B)
- [x] #36 B: 확인 필요 배너(납부액≠청구)·원비 변경 반영(그 달부터 미리보기)·이 금액으로 청구 수정(accept_payment_amount, 되돌리기 시험 확인)·행정업무 원비 수납 카드 수납 상세 링크
- [ ] #36 A·C: 수집기 쪽 작업 — 이 프로젝트 밖(원장 수집기 코드)

# Earlier task (2026-11-17 요청서 #32 V2 · #33 · #34)
- [x] #32 V2: 미납 탭 기간 선택·납부기한 기준 미납·결제일 기준 결제내역·퇴원/휴학 배지 (미리보기 17행/32행, 달력 17명 일치)
- [x] #33: 자동취소 트리거(되돌리기 시험으로 동작 확인)·기존 정리 0건·퇴원 당월 배지·자동취소 안내
- [x] #34: apply_fee_change(되돌리기 시험 확인)·원비 변경 미리보기(김혜원 1건 530,000→600,000, 저장 안 함)·달력 반영 버튼·일괄 생성은 이미 현재 원비 사용
- [x] #34: 교재 관리 운영설정 아래로 이동·고정핀 저장 실패 처리/최신 정보 읽기/터치 표시 (고정·해제 새로고침 후 유지 확인)

# Previous tasks
- [x] Exclude pre-2026-10 months from unpaid judgement using recorded non-canceled payments only; authenticated September preview confirms 88 students/92 payments/36,355,000 won and zero unpaid, October keeps 17 unpaid/partial, historical billing controls hidden, Park Seojeong September 127,500 preserved and unpaid only from October, income September matches; 88 tests passed and build OK, no data/backend changes or publishing.
- [x] Add existing test-result viewing and editing to dashboard inline lesson entries; canonical slots 1/2 and legacy result fallbacks, changed-field saves preserving metadata/submitted state, refresh without clearing lesson edits, and visible read/conflict errors; authenticated display/edit/refresh and 872px/390px layout checked without saving real results, isolated persistence tests run, no backend changes or publishing.
- [x] Verify October 26 reupload: SQL byte-identical to existing migration; live function and authenticated reads confirm October 525,000, November 600,000, one override and November billing 600,000; 87 November bills/no inactive students and read-only recalculation comparison 0 changes; required UI/types inspected, November row and October no-unpaid UI verified, 13 tests passed with no runtime errors; no duplicate migration, record edits, function deployment, secrets, or publishing.
- [x] Keep calendar-roster names pinned horizontally; add independent exact-source/bank filtering, paid-only and recent 7/30-day views sorted by latest actual payment with matching payment details; 58 tests passed and authenticated read-only UI verified 87 students, 43 paid students, 12 recent records, kiosk/bank filters, empty 출결버스 (no alias assumed), reset/detail and sticky names at 870px/390px; no ledger writes, backend changes, or publishing.
- [x] Verify the latest reuploaded monthly-fee fixing request: SQL byte-identical to applied migration; authenticated reads confirm October 525,000, November 600,000, one November override, November billing 600,000, 87 rows with no inactive students, and recalculation 0 changes; existing required UI/types inspected and 28 tests passed; no duplicate migration, student record writes, runtime errors, or publishing.
- [x] Show scheduled tuition dates alongside actual payment dates and early/on-time/late day differences in the monthly roster, payment history, daily records, and student details; persisted due dates take precedence with labelled current-setting fallback, split payments stay individual; 50 tests passed and authenticated read-only checks verified 87 students, 65 payments, 20 payment dates, student search/detail, 768px layout and no runtime errors; no record writes, backend changes, or publishing.
- [x] Add read-only date-grouped imported tuition payments with student, amount, billing month, source, and recorded/review/canceled status; 24 tests passed, authenticated UI reads verified 65 records across 20 payment dates and one registration date, student search/detail, date/state filters and review-queue navigation, no narrow-screen overflow or runtime errors; no payment writes, backend changes, or publishing.
- [x] Recheck the reuploaded monthly fee fixing request: SQL matches applied migration byte-for-byte; authenticated reads confirm October 525,000, November 600,000, November billing 600,000, 87 rows/no inactive students, and the recalculation button reports 0 changes; the fixed-fee section shows one row and next-month default; 28 tests passed, no duplicate migration, record changes, or publishing.
- [x] Add sorting choices to the filtered tuition payment list and show scheduled tuition collection dates; 27 targeted tests passed and authenticated read-only checks verified 87 students, search, 44 unpaid/partial students, date/name/fee sorting, calendar-day selection, and desktop/narrow layouts; no records changed or publishing.
- [x] Apply student monthly fee fixing and its UI — original SQL applied byte-for-byte, generated types refreshed, override save/reload/delete verified using a zero-fee teacher test account and cleaned up, and 34 targeted tests passed; no publishing or function deployments.
- [x] Add tuition main-tab student search, payment-status filters, and reset; verified 87 live students (44 unpaid/partial, 43 paid), detail opening, and narrow-screen display without changing payment data.
- [x] Implement tuition ledger shared month/fee rules and one-row-per-student billing generation.
- [x] Add student payment details, receipts/bulk print, and review queue.
- [x] Add receipt numbering and verify historical backfill, October paid status, and November generation (87 student rows; no 휴학 students).
- [x] Resolve 유나린 November fee mismatch — authenticated monthly fee reads confirm October 525,000 and November 600,000; October has no unpaid month, November billing is 600,000, and the November recalculation button reports 0 changed across 87 student rows with no 휴학 students.
- [x] Add inline title, description, and assignee correction to new-registration office task details.
- [x] Verify correction save/cancel and reload readback on a real registration task with unchanged contents; only task fields are updated.
- [x] Allow choosing question-by-question analysis or overall teacher comment for individual exam submission.
- [x] Show parents the published subject analysis materials together with the submitted individual feedback.
- [x] Validate submission rules, both teacher inputs, and existing published parent feedback without changing real student records.
- [ ] Verify a new submission through parent readback — blocked because this would submit/publish real student feedback; no real records changed during checks.- [x] Add admin-only textbook settlement page (/admin/textbook-settlements): cutoff-date paid list per teacher, settlement date record, cumulative history, Excel export, undo; RPC self-check in migration 0042 and 6 tests passed; authenticated UI not opened; scope question (in-house only vs all requested) pending; not published.

# 개인 사정 결석 안내 (2026-12-18)
- [x] 학부모 결석 알림에서 ‘개인 사정 · 별도 보강 없음’ 선택 및 기존 안내로 전환, 예약된 보강이 있으면 선택 차단
- [x] 미리보기·발송의 보강 문구 공유 및 선택 전달, 가상 테스트 10개·브라우저 확인·빌드 OK
- [x] send-attendance-notification만 배포, 실제 학부모 발송·학생 기록 변경·프런트 게시 없음

# 2027 수강신청 원장 편집
- [x] 신청 내용 편집·새 신청서 추가, 수정 전 원본 보존 및 원장 전용 저장
- [x] 가상 입력 시험 35개·브라우저 수정/추가/취소/원본 보기 검증; 실제 저장 요청은 가로채 확인, 실제 신청 수정·게시 없음
# 2027 수강신청 원장 선택 화면
- [x] 원장 편집·추가도 학부모 신청 화면과 같은 수업 선택·할인 계산·전문 생성으로 통일
- [x] 재원생 선택 시 신청자 구분과 학부모/학생 연락처 자동 입력, 가상 검증 후 실제 신청·게시 없음

# 수강신청 숫자 박스 학생 보기
- [x] 전체·학년·과목·러닝메이트·특강 박스에서 같은 화면의 집계 기준 학생 신청 목록 연결
- [x] 규칙 시험 24개 통과, 실제 화면의 14개 박스 인원 일치·상세 펼침·새로고침 선택 유지·전체 원본 목록 복귀 확인; 실제 신청 변경·게시 없음

# 겨울 러닝메이트 기본 학습관리 (#38)
- [x] 명단·과제·사진 인증·순공부시간 저장 및 직원/학생 권한
- [x] 교사 날짜별 관리·명단·일괄 과제·통과/다시 하기·시간 수정
- [x] 학생 등하원·사진 제출·이어하기·주간 기록·바로가기
- [x] 규칙 시험 13개·가상 DB 되돌림·화면 확인·학생 통로 배포; 가상 학생 실제 사진 업로드/등하원/교사 확인 저장과 새로고침 유지 확인, 시험 학생·사진 정리
- 보류: AI 확인 질문·응원·한 줄 답장·주간 문자 — 원장 선택으로 이번 단계 제외; AI는 다음 단계, 응원 말투·문자 형식 확정 대기

# 러닝메이트 주간 플래너 (#47)
- [x] 주간 계획·휴무일·승인/반려·일수 분할·이월 및 재계산 보호
- [x] 학생 계획/필기·캡처 인증/하원 조건, 직원 플래너·일괄 입력·승인 대기 표시
- [x] AI 사진 확인·다른 날 캡처 중복·하루 2개 질문 및 답변
- [x] 규칙 시험 29개·DB 되돌림(분할·이월·하원·하루 두 질문)·실제 학생 제출/반려/재제출/승인/새로고침·직원 일괄/승인취소·휴무 제외·학생 가상 사진 화면·실제 AI 가상 사진 응답 검증, student-data 배포; 시험 학생과 기록 정리
- [ ] 운영일 실제 학생 사진 제출부터 AI 확인·하원까지 통합 확인 — 2027-01-04 운영 시작 이후(현재 운영일 밖이라 차단 유지)
- 보류: 응원·주간 문자 — 기존 결정 유지
