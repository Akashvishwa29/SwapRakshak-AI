# SwapRakshak AI

[Launch judge demo](https://swaprakshak-hacksmart-29.dancingbrine16.chatgpt.site/) · [Demo script](DEMO.md) · [Strategy comparison](https://swaprakshak-hacksmart-29.dancingbrine16.chatgpt.site/lab.html)

HackSmart 2.0, problem 3 — Station Back in Service. Report an outage in Hindi, route drivers to available batteries, assign a technician and test whether a false repair gets rejected.

### No installation

Open the demo in a current desktop browser. Use the **same tab** and the Operations link to switch roles. Each tab runs the simulation with SQLite in WebAssembly. State lives in browser session storage. Close the tab for a new sandbox. Use fictional data only. The static demo has no shared server or login.

Try Strategy lab → Replay fixed BS-014 example. In the simulated 30-minute outage, capacity-aware routing served 24 drivers versus 18 with nearest routing, at 38.4 additional total km. See [scenario assumptions](DEMO.md).

Voice and generation run on demand in your browser. First use downloads Transformers.js from jsDelivr and model files from Hugging Face (about 260 MB for Hindi and 760 MB for Qwen). Use a laptop with adequate free memory and allow time for initialization. A microphone requires permission. Ordinary text, dispatch, verification and strategy replay work without AI downloads. If the CDN is blocked use the local setup below.

### Development

Run `npm ci`, then `node build-pages.js && node pages-test.js` to regenerate and validate the static docs directory. GitHub Pages serves only docs. The local backend uses Node SQLite and the same simulator and planner. Node 24 is recommended.

# SwapRakshak local simulator

Run Node.js 24 with `node server.js` in this folder, or double-click Start.command on macOS. Open http://127.0.0.1:8743/ and keep the terminal running. Stop with Ctrl+C. No package installation, network service or keys required. Run `node test.js` for the isolated integration suite.

Select BS-014. Assign a technician and start repair. Enter notes and report fixed without clearing the fault. The backend reopens the incident on the next simulated tick. Restart repair, clear the fault in the inspector, enter fresh notes, then report fixed again. Keep simulation running for 30 simulated seconds (about 3 seconds at 10×). Expand Closed and archived cases to review the evidence.

The simulator models connectivity, power, charger capacity, alarm state and available inventory. These are synthetic conditions, not equipment tests. For empty inventory wait for charging to complete. Manual descriptions are recorded but not interpreted. Reports on the same station merge into one active incident. A technician may hold one active case. Reset archives unfinished incidents and reseeds the network.

SQLite stores the current simulation snapshot and incident history in operations.sqlite beside the server. Every browser on this computer shares the same local state. This is a single-user demo without authentication. Keep it on loopback and use fictional data.

## Recovery assistant

Submit a partner report such as “teen charger kaam nahi kar rahe aur line lagi hai”. The local classifier scores character trigrams against a small built-in example set. Rules extract counts and queue mentions, flag some potential hazards and compare the reported symptom with a simulator snapshot. The timeline advances once per wall-clock second even if the simulation clock is paused. Use Recheck signals for a new snapshot. Escalation ranks eligible technicians by ETA. A flagged safety report raises priority and blocks verification until the demo operator records simulated clearance during repair.

The assistant supports five fault categories and a safety override. Separate local models support voice and drafts. There is no real emergency contact or authorized safety procedure. Negation, multilingual spelling variants and complex complaints can be misclassified. Use fictional scenarios only.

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

Use the public Partner portal in an up-to-date desktop Chrome window. Allow microphone access or upload a short Hindi WAV. First use downloads approximately 260 MB for Whisper Small and 760 MB for Qwen on the Technician page, plus the inference runtime. Leave the tab open for the first run. Processing takes place in a dedicated browser worker.

The browser stores versioned model parts in Cache Storage when available. A dropped transfer retries automatically with backoff and HTTP byte ranges. A reload can reuse completed 8 MiB blocks, subject to storage quota and browser eviction. The recording itself is held only in memory. Use Retry last recording after an error without leaving the page, or reselect the file after a reload. Browser restrictions, device memory and network access to Hugging Face and jsDelivr can affect availability. Text intake and manually entered service notes remain available.

Run `node download-test.js` for interrupted transfer and cache replay tests. Run `node build-pages.js` after editing the worker or portal. For a fresh browser smoke test use synthetic speech and check that the editable Hindi transcript precedes submission and generated handovers show simulator readings separately.
