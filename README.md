# SwapRakshak AI

[Launch judge demo](https://swaprakshak-hacksmart-29.dancingbrine16.chatgpt.site/) · [Six-slide pitch](presentation/README.md) · [Demo script](DEMO.md) · [Strategy comparison](https://swaprakshak-hacksmart-29.dancingbrine16.chatgpt.site/lab.html)

HackSmart 2.0, problem 3 — Station Back in Service. Report an outage in Hindi, route drivers to available batteries, assign a technician and test whether a false repair gets rejected.

### Station Back in Service

Select **Run judge demo** on Operations. It runs the actual recovery engine in a temporary SQLite savepoint and plays six steps. It rolls back the scenario and restores the simulation state. Normal clock activity continues outside the replay.

For a manual run, choose a healthy station, inject **Pack not charging**, and open Partner in the same tab. Inspect the simulated battery ID, then answer the dashboard checks. Missing status or an unresolved issue triggers technician dispatch. If no qualified crew is free the agent retries. A safety report bypasses partner checks. No physical equipment or emergency service connects to the simulator.

- Diagnosis confidence uses a rule-based scale. Matching evidence scores 90, telemetry alone 60, conflicting reports 35 and absent corroboration 20. This is not a calibrated probability.
- In Technician, start the repair. Optionally attach a fictional JPEG, PNG or WebP up to 8 MB. The browser re-encodes it as a small JPEG before saving the repair attempt. Limit 16 photos per database. Public sessions store evidence in the tab. The local server writes to SQLite. Use synthetic images only.
- Report a fix before clearing the fault. Review the failure, restart the repair, clear the fault and report again. The pack check requires simulated charge progress or completion. No attachment can bypass verification.
- Driver shows in-app alerts for the selected station, projected shortages, reservation changes and verified recovery. Keep this portal open to see updates. No external messages or push service.
- Operations shows elapsed time per incident, total unavailable station-seconds and mean time to verified recovery. Downtime counts power loss, safety hold or zero ready stock while an incident is tracked. Network loss alone does not prove downtime. Reset archives ongoing incidents and preserves history. MTTR excludes unfinished and archived cases.

### No installation

Open the demo in a current desktop browser. Use the **same tab** and the Operations link to switch roles. Each tab runs the simulation with SQLite in WebAssembly. State lives in browser session storage. Close the tab for a new sandbox. Use fictional data only. The static demo has no shared server or login.

Try Strategy lab → Replay fixed BS-014 example. In the simulated 30-minute outage, capacity-aware routing served 24 drivers versus 18 with nearest routing, at 38.4 additional total km. See [scenario assumptions](DEMO.md).

Partner → Speak Hindi uses browser dictation (hi-IN). Allow microphone access. Your browser may send speech to its recognition service. Review the text before submitting. Technician → Generate handover uses a bundled 27 KB neural next-word model trained on synthetic incident states. It only drafts station handovers. No API key or separate model download is required for these two actions.

### Development

Run `npm ci`, then `node build-pages.js && node pages-test.js` to regenerate and validate the static docs directory. GitHub Pages serves only docs. The local backend uses Node SQLite and the same simulator and planner. Node 24 is recommended.

# SwapRakshak local simulator

Run Node.js 24 with `node server.js` in this folder, or double-click Start.command on macOS. Open http://127.0.0.1:8743/ and keep the terminal running. Stop with Ctrl+C. No package installation, network service or keys required. Run `node test.js` for the isolated integration suite.

Select BS-014. Assign a technician and start repair. Enter notes and report fixed without clearing the fault. The backend reopens the incident on the next simulated tick. Restart repair, clear the fault in the inspector, enter fresh notes, then report fixed again. Keep simulation running for 30 simulated seconds (about 3 seconds at 10×). Expand Closed and archived cases to review the evidence.

The simulator models connectivity, power, charger capacity, alarm state and available inventory. These are synthetic conditions, not equipment tests. For empty inventory wait for charging to complete. Manual descriptions are recorded but not interpreted. Reports on the same station merge into one active incident. A technician may hold one active case. Reset archives unfinished incidents and reseeds the network.

SQLite stores the current simulation snapshot and incident history in operations.sqlite beside the server. Every browser on this computer shares the same local state. This is a single-user demo without authentication. Keep it on loopback and use fictional data.

## Recovery assistant

Submit a partner report such as “teen charger kaam nahi kar rahe aur line lagi hai”. The local classifier scores character trigrams against a small built-in example set. Rules extract counts and queue mentions, flag some potential hazards and compare the reported symptom with a simulator snapshot. The timeline advances once per wall-clock second even if the simulation clock is paused. Use Recheck signals for a new snapshot. Escalation ranks eligible technicians by ETA. A flagged safety report raises priority and blocks verification until the demo operator records simulated clearance during repair.

The assistant supports six fault categories and a safety override. Separate local models support voice and drafts. There is no real emergency contact or authorized safety procedure. Negation, multilingual spelling variants and complex complaints can be misclassified. Use fictional scenarios only.

## Network response

Select a healthy station, pause, and inject Demand surge. Inspect the dashed routes, reservations and forecast, then resume at 60× to watch arrivals. For a second failure, inject Power outage at a receiving station. Auto-routing runs every 30 simulated seconds. Turning it off stops new automatic bookings while existing trips still progress. Redistribute now runs one allocation pass. Apply dispatch plan commits the current server-side batch. The incident desk also allows selection from eligible free technicians.

The technician optimizer searches subsets of eight fictional technicians, using required skill, availability, priority, queue and travel time from fixed bases. No live traffic or GPS. Stockout is time to depletion of uncommitted stock, using queue, reservations, scheduled completions and the expected interval after the next simulated arrival. No additional charging cycles are forecast, so long horizons can be conservative. Offline or unreachable stations are excluded.

Routing is a greedy simulation with automatic acceptance, one battery per driver and a common 10 km reach. The 20-minute reserve protects two units, with a cap of eight waiting plus inbound at allocation. When receiving capacity falls, affected drivers return to the origin dispatch queue, without modeling a physical return trip. Counts represent routing events, so a rebooking counts again. No guarantee against unpredicted demand.

Run node planner-test.js, node agent-test.js and node test.js for the simulation, complaint and API suites.

## Local AI and responsive portals

On a fresh checkout use Node 24, npm, curl and a POSIX shell. Run `sh setup.sh` once in this directory, then `node server.js`. Setup downloads dependencies and about 1 GB of model files. Allow extra space for installation. No API keys or paid subscriptions. On the original demo Mac the models are already installed. The core simulator runs without model installation.

Open http://127.0.0.1:8743/ and use Partner, Technician, Driver or Strategy lab. These responsive views share the same SQLite state. The service binds only to loopback. Use a narrow browser window or mobile emulation on the demo machine. There is no public endpoint or role authentication.

Partner accepts microphone input and audio files up to 30 seconds. Local Whisper Small transcribes Hindi. Review and submit the transcript manually. Audio is processed in memory. Submitted text persists locally. Technician can generate a draft with Qwen. Readings come from the simulator. A filter rejects certain drafts and falls back to a template. Never rely on generated text for repairs. Driver accepts an alternative for one new simulated driver, with one active reservation per browser. For the comparison assumptions and walkthrough see DEMO.md.

Models downloaded separately from [Whisper Small ONNX](https://huggingface.co/Xenova/whisper-small) and [Qwen 2.5 0.5B Instruct ONNX](https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct). Third-party licenses apply. No weights ship in the source archive.

Run `node feature-test.js` for portal API checks. To exercise the models too, pass a path to a 16 kHz mono float32 little-endian Hindi speech file as its first argument. The suite uses an in-memory database. 

### Browser AI reliability


Browser speech support and accuracy vary. Try keyboard dictation or the editable example if unavailable. The optional local microphone and file upload use Vosk Hindi 0.22 (about 48 MB including runtime, loaded only on demand). Audio stays in the tab in this mode. Model parts are cached when browser storage permits. Use fictional data only.

Run `node build-pages.js` then `node pages-test.js` to check the public simulation and 105 supported handover contexts. Rebuild the compact weights with `python3 train-handover.py` (NumPy). The full Whisper/Qwen setup above is for the Node server only.

Run the end-to-end judge checks with Playwright and Chrome installed. Serve docs on loopback port 18765, then run `node judge-test.cjs`. To check a deployed sandbox, pass its full URL ending in a slash. The tests use fresh browser contexts with synthetic cases and reset only their own session.

Run `node recovery-api-test.js` for server-side recovery and isolation checks. With Playwright, Chrome and WebKit installed, run `node recovery-test.cjs` against docs served on loopback port 18765 or pass the public URL with a trailing slash. This uses synthetic screenshots as repair attachments.
