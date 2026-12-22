// admin-payments.js: list open job payments and verify them.
(() => {
  "use strict";

  const client = window.hustlehubClient;
  const home = document.getElementById("adminSection");
  if (!client || !home) return;

  const section = document.createElement("section");
  section.className = "activation-card";
  section.innerHTML = `
    <h3>Job payments to verify</h3>
    <button type="button">Refresh payments</button>
    <p role="status"></p>
    <div></div>`;
  home.appendChild(section);

  const refresh = section.querySelector("button");
  const status = section.querySelector("p");
  const list = section.querySelector("div");

  async function load() {
    list.replaceChildren();
    const { data, error } = await client
      .from("job_post_payments")
      .select("id,job_id,phone,amount,status,created_at")
      .in("status", ["pending", "unknown"])
      .order("created_at");
    if (error) {
      status.textContent = error.message;
      return;
    }
    status.textContent = data.length
      ? `${data.length} open payment(s).`
      : "Nothing to show.";
    data.forEach(addCard);
  }

  function addCard(payment) {
    const card = document.createElement("article");
    card.className = "job-card";

    const info = document.createElement("p");
    info.textContent = `Job ${payment.job_id} | ${payment.phone} | ` +
      `KSh ${payment.amount} | ` +
      new Date(payment.created_at).toLocaleString("en-KE");

    const receipt = document.createElement("input");
    receipt.placeholder = "Receipt from Till statement";
    const amount = document.createElement("input");
    amount.type = "number";
    amount.placeholder = "Amount on statement";

    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Verify payment";
    button.addEventListener("click", async () => {
      button.disabled = true;
      const { data, error } = await client.functions.invoke(
        "mpesa-stk-push?action=verify",
        {
          body: {
            payment_id: payment.id,
            receipt: receipt.value,
            amount: Number(amount.value),
          },
        },
      );
      if (error) {
        const details = await error.context?.json?.().catch(() => null);
        status.textContent = details?.error || "Could not verify.";
        button.disabled = false;
        return;
      }
      await load();
      status.textContent = `Payment marked ${data.status}.`;
    });

    card.append(info, receipt, amount, button);
    list.appendChild(card);
  }

  refresh.addEventListener("click", load);
})();
