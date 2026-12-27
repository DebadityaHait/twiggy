export function Results() {
  return (
    <main className="page">
      <h1>How well it works</h1>
      <p className="lead">
        We ran all 40 supplied requests locally on 27 December 2026. Genie used the rules engine for every turn.
      </p>
      <section className="suite">
        <h2>Ordering from chat</h2>
        <div className="scroll" tabIndex={0} role="region" aria-label="Ordering results">
          <table>
            <thead>
              <tr>
                <th>Engine</th>
                <th>Passed</th>
                <th>Violations</th>
                <th>Calls per task</th>
                <th>Median turn</th>
                <th>95th percentile</th>
                <th>Model cost</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Rules</th>
                <td>40 of 40</td>
                <td>0</td>
                <td>5.2</td>
                <td>22 ms</td>
                <td>63 ms</td>
                <td>$0</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          For 16 requests no matching meal was available. Explaining that safely can count as success. The 40 cases
          cover 13 distinct messages across different profiles.
        </p>
        <p>
          These measurements cover the local sample set. They do not predict language model performance, network latency
          or success on unseen requests.
        </p>
        <p>
          To reproduce the run, use <code>npm run evals -- --engine=rules</code>.
        </p>
      </section>
    </main>
  );
}
