# Three-minute demonstration

For a quick overview, click **Run judge demo** on Operations. The replay runs in isolation and takes about eight seconds.

Before the round, run the app, check model availability and use the role links in the same tab. Use a fresh database or archive existing demo incidents with Reset. Keep the clock at 10×. BS-014 starts with a charger fault. Browser microphone permission is needed only for recording.

**0:00–0:30**  Open Partner at BS-014. Say “तीन चार्जर काम नहीं कर रहे हैं।” Review the Hindi transcript before submitting. If the microphone is unavailable, upload a short WAV or type the report. Show the assistant matching three unavailable slots to the complaint.

**0:30–1:00**  Answer Yes to both dashboard checks to trigger automatic dispatch. Apply the dispatch plan for remaining cases. At Technician select BS-014 and draft a handover. Point out the separately supplied telemetry and review the draft. Start the repair.

**1:00–1:35**  On the network map choose an operational central station and inject Demand surge. Show dashed routes and receiving capacity. In Driver, select the affected station, check remaining range and reserve one available alternative for a new virtual driver.

**1:35–2:15**  Return to Technician at BS-014. Enter “Demo attempt before clearance” and report a fix while the charger alarm is active. The case reopens. Start repair again, simulate fault clearance, record a second note and verify. At 10× the 30-second observation takes about three seconds. If stock is empty, wait until inventory recovers and retry.

**2:15–3:00**  Open Strategy lab and replay the fixed example. Compare 18 and 24 swaps, 504 and 391.5 driver minutes and 141.6 and 180 km. Explain why a range-constrained driver may choose differently. Change the group size and compare the live snapshot.

## Questions judges might ask

**What is real?** The local inference, database, dispatch optimization and event logic execute on the laptop. All station readings, distances and drivers are synthetic. The planner cannot actuate physical equipment.

**How does the comparison work?** For the same 24 affected drivers, the station stays offline for 30 minutes. Each destination serves one driver per 30 seconds while stock lasts. No future arrivals, repairs or newly scheduled charge cycles enter this replay. Existing queues and inbound reservations take priority. Each unfinished driver contributes 30 minutes. The planner reserves two batteries against expected local demand. Run node compare.js for exact values.

**What would a live pilot require?** Authenticated roles, consent and retention controls, real station connectors, approved safety procedures, road distances and evaluation on anonymized operational logs.
