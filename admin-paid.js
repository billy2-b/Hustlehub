// admin-paid.js: paid jobs that are still drafts.
(() => {
  "use strict";

  const client = window.hustlehubClient;
  const admin = document.getElementById("adminSection");
  if (!client || !admin) return;

  const section = document.createElement("section");
  section.className = "activation-card";
  section.innerHTML = `
    <h3>Paid jobs waiting to publish</h3>
    <button type="button">Refresh paid jobs</button>
    <p role="status"></p>
    <div></div>`;
  admin.appendChild(section);

  const refresh = section.querySelector("button");
  const status = section.querySelector("p");
  const list = section.querySelector("div");

  async function load() {
    list.replaceChildren();
    status.textContent = "Loading...";

    const paid = await client
      .from("job_post_payments")
      .select("job_id,amount,receipt,created_at")
      .eq("status", "paid")
      .order("created_at", { ascending: false })
      .limit(100);
    if (paid.error) {
      status.textContent = paid.error.message;
      return;
    }

    const drafts = await client
      .from("jobs")
      .select("*")
      .eq("status", "draft")
      .in("id", paid.data.map((p) => p.job_id).filter((id) => !id.includes(":")));
    if (drafts.error) {
      status.textContent = drafts.error.message;
      return;
    }

    status.textContent = `${drafts.data.length} job(s) waiting.`;
    drafts.data.forEach((job) => {
      const payment = paid.data.find((p) => p.job_id === String(job.id));
      addCard(job, payment);
    });
  }

  function addCard(job, payment) {
    const card = document.createElement("article");
    card.className = "job-card";

    const lines = [
      `${job.title} | ${job.company_name} | ${job.county}`,
      job.description,
      `Link: ${job.application_url || "none"}`,
      `Paid KSh ${payment.amount}, receipt ${payment.receipt}`,
    ];
    lines.forEach((text) => {
      const line = document.createElement("p");
      line.textContent = text;
      card.appendChild(line);
    });

    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Publish";
    button.addEventListener("click", async () => {
      button.disabled = true;
      const { data, error } = await client
        .from("jobs")
        .update({ status: "published" })
        .eq("id", job.id)
        .select("id");
      if (error || !data.length) {
        status.textContent = error?.message || "Could not publish.";
        button.disabled = false;
        return;
      }
      await load();
    });

    card.appendChild(button);
    list.appendChild(card);
  }

  refresh.addEventListener("click", load);
})();
