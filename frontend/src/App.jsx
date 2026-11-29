
import { useEffect, useState } from "react";
import federatedReport from "./federated_report.json";
import "./App.css";

const navigation = [
  { id: "dashboard", label: "Overview", icon: "▦" },
  { id: "generator", label: "RTL Generator", icon: "⌘" },
  { id: "verification", label: "Verification", icon: "✓" },
  { id: "model", label: "AI Model", icon: "◈" },
  { id: "federated", label: "Federated Learning", icon: "◎" },
];

function FederatedDashboard() {
  const r = federatedReport;
  const clients = Object.entries(r.clients);
  const baseline = r.baseline_evaluation;
  const federated = r.federated_evaluation;
  const number = (value, digits = 6) => Number(value).toFixed(digits);
  const metrics = [
    ["Completed rounds", r.rounds_completed],
    ["Logical clients", clients.length],
    ["Aggregated parameters", r.aggregated_parameters.toLocaleString("en-US")],
    ["Evaluation loss reduction", `${number(r.loss_reduction_percent, 4)}%`],
  ];
  return (
    <section className="fl-dashboard" aria-label="Federated learning experiment">
      <div className="panel fl-section">
        <div className="panel-kicker">RECORDED EXPERIMENT · NOT LIVE TRAINING</div>
        <h2>{r.experiment}</h2>
        <p>{r.method} · {r.execution}</p>
        <div className="fl-metrics">
          {metrics.map(([label, value]) => (
            <div className="fl-metric" key={label}><span>{label}</span><strong>{value}</strong></div>
          ))}
        </div>
        <p>{r.total_training_samples} synthetic training records · {r.evaluation_samples} held-out records · {r.aggregated_tensors} tensors</p>
      </div>
      <div className="panel fl-section">
        <h2>Held-out RTL completion loss</h2>
        <p>Token-weighted teacher-forced loss; lower is better. Not functional accuracy.</p>
        <div className="fl-loss-grid">
          {[["Original adapter", baseline.mean_loss], ["Federated adapter", federated.mean_loss]].map(([label, loss], i) => (
            <div className="fl-loss" key={label}>
              <span>{label}</span><strong>{number(loss)}</strong>
              <div className="fl-track"><div className={i ? "fl-after" : "fl-before"} style={{ width: `${loss / Math.max(baseline.mean_loss, federated.mean_loss, 0.001) * 100}%` }} /></div>
            </div>
          ))}
        </div>
        <div className="fl-table-wrap"><table className="fl-table"><thead><tr><th>Evaluation design</th><th>Original loss</th><th>Federated loss</th><th>Target tokens</th></tr></thead><tbody>
          {baseline.samples.map(sample => {
            const after = federated.samples.find(item => item.module === sample.module);
            return <tr key={sample.module}><td>{sample.module}</td><td>{number(sample.loss)}</td><td>{after ? number(after.loss) : "N/A"}</td><td>{sample.target_tokens}</td></tr>;
          })}
        </tbody></table></div>
      </div>
      <div className="panel fl-section">
        <h2>Local training and aggregation</h2>
        <div className="fl-table-wrap"><table className="fl-table"><thead><tr><th>Client</th><th>Samples / steps</th><th>Mean training loss</th><th>Parameter Δ L2</th><th>Weight</th><th>Training time</th><th>Redistributed</th></tr></thead><tbody>
          {clients.map(([name, c]) => <tr key={name}><td>{name}</td><td>{c.samples} / {c.optimizer_steps}</td><td>{number(c.mean_training_loss)}</td><td>{number(c.parameter_delta_l2)}</td><td>{number(r.aggregation_weights[name] * 100, 2)}%</td><td>{number(c.training_seconds, 3)} s</td><td>{r.redistribution_verified[name] ? "Verified" : "Not verified"}</td></tr>)}
        </tbody></table></div>
        <div className="fl-client-grid">{clients.map(([name, c]) => <div className="fl-metric" key={name}>
          <span>{name} · optimizer step loss</span>
          {c.step_losses.map((loss, i) => <div className="fl-step" key={i}><span>{i + 1}</span><div className="fl-track"><div className="fl-before" style={{width: `${loss / Math.max(...c.step_losses, 0.001) * 100}%`}} /></div><span>{number(loss, 4)}</span></div>)}
        </div>)}</div>
        <p>Global parameter change L2: {number(r.global_parameter_delta_l2)} · Aggregation: {number(r.aggregation_seconds, 3)} s · Original adapter unchanged: {r.original_adapter_unchanged ? "Verified" : "Not verified"}</p>
      </div>
      <div className="panel fl-section"><h2>Scope and limitations</h2><p>One round on a single GPU, with synthetic, non-IID logical clients. Redistribution checks are not evidence of networked clients or privacy guarantees. Step losses use different examples. Lower held-out loss does not establish improved RTL functional correctness. The original adapter remains the application baseline; this page displays saved research evidence, not a model switch.</p><p className="fl-source">Source: federated_report.json</p></div>
    </section>
  );
}

function App() {
 const [activePage, setActivePage] = useState("generator");
 const [specification, setSpecification] = useState("");
 const [moduleName, setModuleName] = useState("my_module");
 const [generatedCode, setGeneratedCode] = useState("");
 const [generating, setGenerating] = useState(false);
 const [generationError, setGenerationError] = useState("");

 const [testbenchCode, setTestbenchCode] = useState("");
 const [generatingTestbench, setGeneratingTestbench] = useState(false);
 const [testbenchGenerationError, setTestbenchGenerationError] = useState("");
 const [verifying, setVerifying] = useState(false);
 const [verificationResult, setVerificationResult] = useState(null);
 const [verificationError, setVerificationError] = useState("");
 const [backendStatus, setBackendStatus] = useState("checking");
 const [rtlSource, setRtlSource] = useState("");
 const [lastInference, setLastInference] = useState(null);
 const busy = generating || generatingTestbench || verifying;

 useEffect(() => {
   const controller = new AbortController();
   async function checkHealth() {
     try {
       const response = await fetch("/api/health", { signal: controller.signal });
       if (!response.ok) throw new Error("Health request failed");
       const data = await response.json();
       if (!controller.signal.aborted) setBackendStatus(data.status === "ok" && data.service === "semicon-api" ? (data.model_configured ? "configured" : "unconfigured") : "offline");
     } catch {
       if (!controller.signal.aborted) setBackendStatus("offline");
     }
   }
   checkHealth();
   const timer = setInterval(checkHealth, 15000);
   return () => { controller.abort(); clearInterval(timer); };
 }, []);

 function clearVerification() {
   setVerificationResult(null);
   setVerificationError("");
 }

 function clearTestbench() {
   setTestbenchCode("");
   setTestbenchGenerationError("");
   clearVerification();
 }

 function clearDesign() {
   setGeneratedCode("");
   setRtlSource("");
   setGenerationError("");
   clearTestbench();
 }

 function apiError(data, fallback) {
   return typeof data?.detail === "string" ? data.detail : Array.isArray(data?.detail) ? data.detail.map(item => item.msg || "Invalid input").join("; ") : fallback;
 }

async function handleGenerate() {
  if (busy) return;
  clearDesign();
  setGenerating(true);
  const started = performance.now();

  try {
    const response = await fetch("/api/v1/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        specification: specification,
        hdl: "verilog",
        module_name: moduleName,
        constraints: [],
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(apiError(data, "Generation request failed."));
    }

    const code = data.code;

    if (typeof code !== "string" || !code.trim()) {
      throw new Error("The model returned no Verilog code.");
    }

    setGeneratedCode(code);
    setRtlSource("AI generation");
    setLastInference({ status: "Returned RTL", seconds: (performance.now() - started) / 1000, model: data.model || "Not reported", requestId: data.request_id || "Not reported", module: moduleName, at: new Date().toISOString() });
  } catch (error) {
    setGenerationError(error.message);
    setLastInference({ status: "Failed", seconds: (performance.now() - started) / 1000, error: error.message, module: moduleName, at: new Date().toISOString() });
  } finally {
    setGenerating(false);
  }
}

async function handleGenerateTestbench() {
  if (busy) return;
  clearTestbench();
  if (!generatedCode.trim() || !specification.trim()) {
    setTestbenchGenerationError(
      "RTL code and circuit specification are required."
    );
    return;
  }

  setGeneratingTestbench(true);

  try {
    const response = await fetch("/api/v1/generate-testbench", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        specification: specification,
        rtl_code: generatedCode,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        apiError(data, "Testbench generation request failed.")
      );
    }

    if (typeof data.testbench_code !== "string" || !data.testbench_code.trim()) {
      throw new Error("The generator returned no testbench code.");
    }

    setTestbenchCode(data.testbench_code);
  } catch (error) {
    setTestbenchGenerationError(error.message);
  } finally {
    setGeneratingTestbench(false);
  }
}

async function handleVerify() {
  if (busy) return;
  if (!generatedCode.trim() || !testbenchCode.trim()) {
    setVerificationError("RTL and testbench code are required.");
    return;
  }

  setVerifying(true);
  setVerificationError("");
  setVerificationResult(null);

  try {
    const response = await fetch("/api/v1/verify", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        rtl_code: generatedCode,
        testbench_code: testbenchCode,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        apiError(data, "Verification request failed.")
      );
    }

    if (typeof data?.status !== "string" || !data.status.trim()) {
      throw new Error("Verification service returned an invalid result.");
    }
    setVerificationResult(data);
  } catch (error) {
    setVerificationError(error.message);
  } finally {
    setVerifying(false);
  }
}

  const verificationWorkspace = (
              <section className="verification-preview">
                <div className="verification-title">
                  <div className="verification-symbol">V</div>
                  <div>
                    <h2>Verification workspace</h2>
                    <p>Compile and simulate RTL using a Verilog testbench.</p>
                  </div>
                </div>

                <div className="verification-input-area">
                  <button
                    className="generate-button"
                    disabled={
                      !generatedCode.trim() ||
                      !specification.trim() ||
                      busy
                    }
                    onClick={handleGenerateTestbench}
                  >
                    <span>{generatingTestbench ? "..." : "TB"}</span>
                    {generatingTestbench
                      ? "Generating Testbench..."
                      : "Generate Testbench"}

                  </button>

                  {testbenchGenerationError && (
                    <div className="verification-empty">
                      <span className="verification-pending">ERROR</span>
                      <span>{testbenchGenerationError}</span>
                    </div>
                  )}

                  <label className="field-label" htmlFor="testbench-code">
                    TESTBENCH CODE
                  </label>

                  <textarea
                    id="testbench-code"
                    className="specification-input testbench-editor"
                    value={testbenchCode}
                    disabled={busy || !generatedCode.trim()}
                    onChange={(event) => { setTestbenchCode(event.target.value); setTestbenchGenerationError(""); clearVerification(); }}
                    spellCheck={false}
                    placeholder={"Paste your Verilog testbench here...\n\nExample:\nmodule tb;\n  // Test your generated module here\nendmodule"}
                 />

                 <button
                   className="generate-button"
                   disabled={!generatedCode.trim() || !testbenchCode.trim() || busy}
                   onClick={handleVerify}
                 >
                    <span>{verifying ? "..." : "V"}</span>
                    {verifying ? "Running Verification..." : "Compile & Simulate"}
                    {!verifying && <span className="button-arrow"></span>}
                  </button>
                </div>

                {verificationError && (
                  <div className="verification-empty">
                    <span className="verification-pending">ERROR</span>
                    <span>{verificationError}</span>
                  </div>
                 )}

                 {verificationResult && (
                   <div className="verification-empty">
                     <span
                       className={`verification-pending ${
                        verificationResult.status === "passed"
                          ? "result-passed"
                          : "result-failed"
                       }`}
                     >
                       {verificationResult.status?.toUpperCase() || "RESULT"}
                      </span>

                      <div className="verification-result-details">
                        {verificationResult.compile_output && (
                          <div>
                            <strong>Compilation output</strong>
                            <pre>{verificationResult.compile_output}</pre>
                          </div>
                        )}

                        {verificationResult.simulation_output && (
                          <div>
                            <strong>Simulation output</strong>
                            <pre>{verificationResult.simulation_output}</pre>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                 {!verificationResult && !verificationError && !busy && (
                   <div className="verification-empty">
                     <span className="verification-pending">NOT STARTED</span>
                     <span>
                       Enter a testbench and run simulation to view the actual verification result.
                     </span>
                   </div>
                 )}
               </section>
  );

  const activeLabel =
    navigation.find((item) => item.id === activePage)?.label || "Overview";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">S</div>
          <div>
            <div className="brand-name">Semicon<span>.AI</span></div>
            <div className="brand-version">ENGINEERING PLATFORM</div>
          </div>
        </div>

        <div className="sidebar-section">WORKSPACE</div>

        <nav className="navigation">
          {navigation.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${activePage === item.id ? "active" : ""}`}
              onClick={() => setActivePage(item.id)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {item.id === "generator" && (
                <span className="nav-indicator" />
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="system-card">
            <div className="system-heading">
              <span className={`status-dot status-${backendStatus}`} />
              Platform status
            </div>
            <div className="system-description">
              {({ checking: "Checking local backend…", configured: "Local backend reachable. Model endpoint configured; inference not checked here.", unconfigured: "Local backend reachable. Model endpoint not configured.", offline: "Local backend unavailable or health check failed." })[backendStatus]}
            </div>
          </div>
          <div className="sidebar-footer">
            <span>SEMICON.AI</span>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <span>/</span> <strong>{activeLabel}</strong>
          </div>
          <div className="topbar-right">
            <span className="environment-label">DEVELOPMENT ENVIRONMENT</span>
            <div className="profile-mark">S</div>
          </div>
        </header>

        <div className="page-content">
          <section className="welcome-section">
            <div>
              <div className="eyebrow">INTELLIGENT HARDWARE DESIGN</div>
              <h1>
                {activePage === "generator"
                  ? "RTL Generator"
                  : activeLabel}
              </h1>
              <p className="page-description">
                {activePage === "generator"
                  ? "Turn your hardware ideas into Verilog code, then validate them through simulation."
                  : `Explore the ${activeLabel.toLowerCase()} capabilities of the Semicon.AI platform.`}
              </p>
            </div>
            <div className="platform-chip">
              <span className="chip-dot" />
              AI-POWERED ENGINEERING
            </div>
          </section>

          {activePage === "generator" ? (
            <>
              <section className="workflow-strip">
                <div className="workflow-step current">
                  <span className="step-number">01</span>
                  <div>
                    <strong>Describe</strong>
                    <small>Define your circuit</small>
                  </div>
                </div>
                <div className="workflow-line" />
                <div className="workflow-step">
                  <span className="step-number">02</span>
                  <div>
                    <strong>Generate</strong>
                    <small>Create Verilog RTL</small>
                  </div>
                </div>
                <div className="workflow-line" />
                <div className="workflow-step">
                  <span className="step-number">03</span>
                  <div>
                    <strong>Verify</strong>
                    <small>Test circuit behavior</small>
                  </div>
                </div>
              </section>

              <section className="workspace-grid">
                <div className="panel specification-panel">
                  <div className="panel-heading">
                    <div>
                      <div className="panel-kicker">INPUT</div>
                      <h2>Describe your hardware</h2>
                    </div>
                    <span className="panel-icon">EDIT</span>
                  </div>

                  <p className="panel-description">
                    Explain what your digital circuit should do using
                    everyday language or technical specifications.
                  </p>

                  <label className="field-label" htmlFor="module-name">
                    MODULE NAME
                  </label>
                  <input
                    id="module-name"
                    className="text-field"
                    value={moduleName}
                    disabled={busy}
                    onChange={(event) => { setModuleName(event.target.value); clearDesign(); }}
                    placeholder="my_module"
                  />

                  <label className="field-label" htmlFor="specification">
                    CIRCUIT DESCRIPTION
                  </label>
                  <textarea
                    id="specification"
                    className="specification-input"
                    value={specification}
                    disabled={busy}
                    onChange={(event) => { setSpecification(event.target.value); clearDesign(); }}
                    placeholder={"Example:\nCreate an 8-bit synchronous counter with an active-high reset. The counter should increment on every rising clock edge and return to zero when reset is enabled."}
                  />

                  <div className="input-footer">
                    <span>{specification.length} characters</span>
                    <span>Verilog HDL</span>
                  </div>

                  <div className="info-note">
                    <span>INFO</span>
                    Be specific about clock behavior, reset conditions,
                    inputs, and expected outputs.
                  </div>

                  <button
                    className="generate-button"
                    disabled={specification.trim().length < 5 || !moduleName.trim() || busy}
                    onClick={handleGenerate}
                  >
                    <span>{generating ? "...":"GEN"}</span>
                    {generating ? "Generating Verilog..." : "Generate Verilog"}
                    {!generating && <span className="button-arrow"></span>}
                  </button>

                  <div className="trust-note">
                    <span>INFO</span> AI-generated code should be verified
                    before use.
                  </div>
                </div>

                <div className="panel code-panel">
                  <div className="panel-heading code-heading">
                    <div>
                      <div className="panel-kicker">OUTPUT</div>
                      <h2>Verilog source code</h2>
                    </div>
                    <span className="language-tag">VERILOG</span>
                  </div>

                  <div className="editor-toolbar">
                    <div className="editor-tab">
                      <span className="file-dot" />
                      {moduleName || "module"}.v
                    </div>
                    <span className="editor-state">{generating ? "GENERATING" : generatedCode ? "RTL AVAILABLE" : generationError ? "GENERATION FAILED" : "AWAITING GENERATION"}</span>
                  </div>

                  <div className="empty-editor">
                    {generating ? (
                       <>
                         <div className="empty-editor-icon">...</div>
                         <h3>Generating your hardware...</h3>
                         <p>The AI model is processing your circuit specification.</p>
                       </>
                     ) : generationError ? (
                       <>
                         <div className="empty-editor-icon">!</div>
                         <h3>Generation failed</h3>
                         <p>{generationError}</p>
                       </>
                    ) : generatedCode ? (
                      <div className="generated-code">
                <textarea
                  className="code-editor-input"
                  value={generatedCode}
                  disabled={busy}
                  onChange={(event) => { setGeneratedCode(event.target.value); setRtlSource("Edited RTL"); setGenerationError(""); clearTestbench(); }}
                  spellCheck={false}
                />

                <button
                  className="copy-code-button"
                  onClick={() => navigator.clipboard.writeText(generatedCode)}
                >
                  Copy Code
                </button>
              </div>
                   ) : (
                     <>
                       <div className="empty-editor-icon">{"</>"}</div>
                       <h3>Your RTL code will appear here</h3>
                       <p>
                         Describe your circuit and generate Verilog to
                         see the source code in this workspace.
                       </p>
                       <div className="editor-placeholder">
                         <span>01</span> module {moduleName || "my_module"} (...);
                         <br />
                         <span>02</span> &nbsp;&nbsp;// Generated RTL will appear here
                         <br />
                         <span>03</span> endmodule
                        </div>
                      </>
                   )}
                 </div>

                  <div className="editor-footer">
                    <span>HDL: Verilog</span>
                    <span>Source: {rtlSource || "None"}</span>
                  </div>
                </div>
              </section>


              {verificationWorkspace}

            </>
          ) : activePage === "federated" ? (
            <FederatedDashboard />
          ) : activePage === "verification" ? (
            <div className="fl-dashboard">
              <section className="panel fl-section">
                <div className="panel-kicker">SHARED DESIGN SESSION · VERILOG</div>
                <h2>RTL under test</h2>
                <p>Use the current generated design, or paste your own RTL. For automatic testbench generation, enter the specification first, then paste RTL. Changing the specification clears the previous design and results. Manual simulation does not require a specification.</p>
                <label className="field-label" htmlFor="verify-spec">CIRCUIT SPECIFICATION (OPTIONAL FOR MANUAL TESTBENCH)</label>
                <textarea id="verify-spec" className="specification-input" value={specification} disabled={busy} onChange={event => { setSpecification(event.target.value); clearDesign(); }} />
                <label className="field-label" htmlFor="verify-rtl">VERILOG RTL · {rtlSource || "NO RTL LOADED"}</label>
                <textarea id="verify-rtl" className="code-editor-input" value={generatedCode} disabled={busy} spellCheck={false} onChange={event => { setGeneratedCode(event.target.value); setRtlSource("Manual / edited RTL"); setGenerationError(""); clearTestbench(); }} placeholder="Paste a complete Verilog module here" />
                <p>Simulation results apply only to the current RTL and testbench. A passed simulation does not establish correctness for every possible input.</p>
                <button className="secondary-button" onClick={() => setActivePage("generator")}>Open RTL Generator</button>
              </section>
              {verificationWorkspace}
            </div>
          ) : activePage === "model" ? (
            <div className="fl-dashboard">
              <section className="panel fl-section">
                <div className="panel-kicker">LIVE APPLICATION DIAGNOSTICS</div>
                <h2>Inference connection</h2>
                <div className="fl-metrics">
                  <div className="fl-metric"><span>Local backend</span><strong>{backendStatus === "checking" ? "Checking" : backendStatus === "offline" ? "Unavailable" : "Reachable"}</strong></div>
                  <div className="fl-metric"><span>Worker configuration</span><strong>{backendStatus === "configured" ? "Configured" : backendStatus === "unconfigured" ? "Missing" : "Unknown"}</strong></div>
                  <div className="fl-metric"><span>Latest generation request</span><strong>{generating ? "Running" : lastInference?.status || "Not run"}</strong></div>
                </div>
                <p>Backend health does not probe the GPU worker. A generation response is evidence of inference for that request only.</p>
                <button className="secondary-button" onClick={() => setActivePage("generator")}>Open generation workspace</button>
              </section>
              <section className="panel fl-section">
                <h2>Most recent generation in this browser session</h2>
                {lastInference ? <>
                  <div className="fl-metrics">
                    <div className="fl-metric"><span>Module</span><strong>{lastInference.module}</strong></div>
                    <div className="fl-metric"><span>Request duration</span><strong>{lastInference.seconds.toFixed(2)} s</strong></div>
                    <div className="fl-metric"><span>Outcome</span><strong>{lastInference.status}</strong></div>
                  </div>
                  <p>Completed: {new Date(lastInference.at).toLocaleString()} · Browser-measured round trip, not GPU-only time.</p>
                  {lastInference.error ? <p>Diagnostic: {lastInference.error}</p> : <p>Model: {lastInference.model} · Request ID: {lastInference.requestId} · Functional verification not implied.</p>}
                </> : <p>No generation request recorded since this page was loaded. Run RTL generation to collect a real diagnostic.</p>}
              </section>
              <section className="panel fl-section">
                <div className="panel-kicker">KAGGLE MODEL WORKER · RECORDED CONFIGURATION</div>
                <h2>Model and adapter</h2>
                <div className="fl-table-wrap"><table className="fl-table"><tbody>
                  {[["Base model", "codellama/CodeLlama-7b-hf"], ["Quantization", "4-bit NF4, double quantization, FP16 compute"], ["Worker runtime", "Kaggle GPU · Python"], ["Recorded GPU", "NVIDIA Tesla T4"], ["Baseline adapter", "default (inference mode)"], ["LoRA rank / alpha", "16 / 32"], ["LoRA dropout", "0.05"], ["Target projections", "q_proj, v_proj"], ["Supported application HDL", "Verilog only; VHDL not integrated"], ["Federated adapter", "Round 1 exported; not deployed by default"]].map(([label,value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}
                </tbody></table></div>
                <p>Source: Kaggle experiment records (executions 101, 103, 133 and 143). Adapter switching and live GPU telemetry are not available through the current API.</p>
                <button className="secondary-button" onClick={() => setActivePage("federated")}>View federated experiment</button>
              </section>
            </div>
          ) : (
            <div className="fl-dashboard">
              <section className="panel fl-section">
                <div className="panel-kicker">SEMICON.AI · RESEARCH PROTOTYPE</div>
                <h2>Engineering overview</h2>
                <div className="fl-metrics">
                  <div className="fl-metric"><span>Local API</span><strong>{backendStatus === "checking" ? "Checking" : backendStatus === "offline" ? "Unavailable" : "Reachable"}</strong></div>
                  <div className="fl-metric"><span>Current RTL</span><strong>{generatedCode.trim() ? "Loaded" : "Empty"}</strong></div>
                  <div className="fl-metric"><span>Current simulation</span><strong>{verifying ? "Running" : verificationResult?.status || (verificationError ? "Error" : "Not run")}</strong></div>
                  <div className="fl-metric"><span>Recorded FL rounds</span><strong>{federatedReport.rounds_completed}</strong></div>
                </div>
                <p>Current session state above is live; the federated experiment is a saved research report.</p>
              </section>
              <section className="panel fl-section">
                <h2>Engineering tools</h2>
                <div className="fl-client-grid workspace-links">
                  {[["generator","RTL Generator","Generate and edit Verilog from a circuit description."],["verification","Verification","Paste or reuse RTL and run the existing compilation and simulation API."],["model","AI Model","Inspect recorded model configuration and latest inference diagnostics."],["federated","Federated Learning","Explore the saved one-round LoRA experiment."]].map(([id,label,description]) => <div className="fl-metric" key={id}><h2>{label}</h2><p>{description}</p><button className="secondary-button" onClick={() => setActivePage(id)}>Open {label}</button></div>)}
                </div>
              </section>
              <section className="panel fl-section"><h2>Current scope</h2><p>Verilog generation and Icarus Verilog simulation are integrated. Automatic testbench generation is limited to supported circuit families. Model instruction compliance is not guaranteed. VHDL generation and verification, live federated training, adapter selection and general correction remain pending.</p></section>
            </div>
          )}

          <footer className="page-footer">
            <span>SEMICON.AI</span>
            <span>AI-POWERED VERILOG RTL GENERATION & VERIFICATION</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;
