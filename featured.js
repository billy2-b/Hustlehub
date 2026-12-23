// featured.js: employer-paid featured jobs. Free for everyone to open.
(() => {
  "use strict";

  const client = window.hustlehubClient;
  const admin = document.getElementById("adminSection");
  const jobsPage = document.getElementById("jobs");
  if (!client || !admin || !jobsPage) return;

  const element = (tag, text, parent) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  };

  // ---- Everyone: featured jobs at the top of the Jobs page ----
  const top = element("section");
  jobsPage.prepend(top);

  async function showFeatured() {
    const { data, error } = await client.rpc("get_featured_jobs");
    top.replaceChildren();
    if (error || !data?.length) return;
    element("h3", "Featured jobs", top);
    data.forEach((job) => {
      const card = element("article", "", top);
      card.className = "job-card";
      element("h3", `⭐ ${job.title}`, card);
      element("p", `${job.company_name} | ${job.county}`, card);
      element("p", job.description, card);
      if (/^https?:\/\//i.test(job.application_url || "")) {
        const link = element("a", "View application", card);
        link.href = job.application_url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
    });
  }

  client.auth.onAuthStateChange(() => setTimeout(showFeatured, 0));

  // ---- Admin: set the amount and send the employer a prompt ----
  const panel = element("section", "", admin);
  panel.className = "activation-card";
  element("h3", "Feature a job (employer pays)", panel);
  const load = element("button", "Load published jobs", panel);
  load.type = "button";
  const select = element("select", "", panel);
  const amount = element("input", "", panel);
  amount.type = "number";
  amount.min = 50;
  amount.max = 2000;
  amount.placeholder = "Amount, KSh 50 to 2000";
  const phone = element("input", "", panel);
  phone.placeholder = "Employer's M-Pesa number, 07XXXXXXXX";
  phone.maxLength = 10;
  const send = element("button", "Send payment prompt", panel);
  send.type = "button";
  const status = element("p", "", panel);

  load.addEventListener("click", async () => {
    const { data, error } = await client
      .from("jobs")
      .select("id,title,company_name")
      .eq("status", "published")
      .order("created_at", { ascending: false });
    if (error) {
      status.textContent = error.message;
      return;
    }
    select.replaceChildren();
    data.forEach((job) => {
      const option = element(
        "option",
        `${job.title} (${job.company_name})`,
        select,
      );
      option.value = job.id;
    });
    status.textContent = `${data.length} published job(s).`;
  });

  send.addEventListener("click", async () => {
    const price = Number(amount.value);
    if (!select.value) {
      status.textContent = "Load and choose a job first.";
      return;
    }
    if (!Number.isInteger(price) || price < 50 || price > 2000) {
      status.textContent = "Enter a whole amount from 50 to 2000.";
      return;
    }
    if (!/^0(7|1)\d{8}$/.test(phone.value)) {
      status.textContent = "Enter a number starting with 07 or 01.";
      return;
    }

    send.disabled = true;
    status.textContent = "Requesting M-Pesa prompt...";
    try {
      const saved = await client
        .from("jobs")
        .update({ featured_price_kes: price })
        .eq("id", select.value)
        .select("id");
      if (saved.error || !saved.data.length) {
        throw new Error(saved.error?.message || "Could not save the amount.");
      }
      const { data, error } = await client.functions.invoke(
        "mpesa-stk-push?action=feature",
        { body: { job_id: select.value, phone: "254" + phone.value.slice(1) } },
      );
      if (error) {
        const details = await error.context?.json?.().catch(() => null);
        throw new Error(details?.error || "Could not confirm the request.");
      }
      status.textContent = data.message;
    } catch (error) {
      status.textContent = error.message;
    } finally {
      send.disabled = false;
    }
  });
})();
