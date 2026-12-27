# Tuition events (원비 기록)

- Any write that makes a bill 수납 or changes its amount goes through the reason-taking RPCs (`record_tuition_payment`, `assign_tuition_payment`, `cancel_tuition_payment`, `change_tuition_bill`, `*_with_reason`), never a direct table update: money, `tuition_events` row, payment memo and office card save in one transaction, so no change is left unexplained.
- `tuition_events` is append-only for every role, service role included; corrections are new rows. It is staff-only: never read it from parent, student or public endpoints.
