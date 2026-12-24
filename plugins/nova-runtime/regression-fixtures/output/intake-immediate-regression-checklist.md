# Intake immediate-response regression checklist (regression fixture)

Fixed input for Nova's regression suites: what to check when intake answers a request
directly instead of queueing it.

- [ ] Time and date questions are answered immediately, without a queued task.
- [ ] Greetings get a short reply and no task.
- [ ] A request naming a file to read or write is queued for the worker, not answered inline.
- [ ] Scheduling phrases ("every 15m", "in 5m") keep their cadence or delay on the queued task.
- [ ] Questions about the queue ("what failed today?") are answered from queue state.
- [ ] Requests that need internet are queued with internet enabled.
- [ ] The reply never claims work was done when it was only queued.
