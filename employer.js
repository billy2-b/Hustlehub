// employer.js: "Post a job" form. Load it after app.js.
(() => {
  "use strict";

  const client = window.hustlehubClient;
  const home = document.getElementById("homeDashboard");
  if (!client || !home) return;

  const section = document.createElement("section");
  section.className = "activation-card";
  section.innerHTML = `
    <h3>Employers: post a job</h3>
   <p>Posting costs KSh 200. We review each job after payment, usually within
24 hours. If we reject it, we refund the KSh 200.</p>
    <form>
      <label>Job title <input name="title" required maxlength="120"></label>
      <label>Company <input name="company" required maxlength="120"></label>
      <label>County <input name="county" required maxlength="60"></label>
      <label>Description
        <textarea name="description" required maxlength="3000"></textarea>
      </label>
      <label>Application link (optional) <input name="url" type="url"></label>
      <label>M-Pesa number
        <input name="phone" required placeholder="0712345678" maxlength="10">
      </label>
      <button type="submit">Pay to post</button>
      <p role="status"></p>
    </form>`;
  home.appendChild(section);

  const form = section.querySelector("form");
  const button = form.querySelector("button");
  const status = form.querySelector('[role="status"]');
  let draft = null; // reused if the employer retries

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const value = (name) => form.elements[name].value.trim();

    const phone = value("phone");
    if (!/^0(7|1)\d{8}$/.test(phone)) {
      status.textContent = "Enter a number starting with 07 or 01.";
      return;
    }

    button.disabled = true;
    status.textContent = "Saving your job...";

    try {
      const { data: auth } = await client.auth.getUser();
      if (!auth?.user) throw new Error("Please log in first.");

      if (!draft || draft.owner !== auth.user.id) {
        const { data, error } = await client
          .from("jobs")
          .insert({
            owner_id: auth.user.id,
            title: value("title"),
            company_name: value("company"),
            county: value("county"),
            description: value("description"),
            application_url: value("url") || null,
            work_type: "Full-time",
            category: "General",
            access_type: "free",
            status: "draft",
            verified: false,
          })
          .select("id")
          .single();
        if (error) throw error;
        draft = { id: data.id, owner: auth.user.id };
      }

      status.textContent = "Requesting M-Pesa prompt...";
      const { data, error } = await client.functions.invoke(
        "mpesa-stk-push",
        { body: { job_id: draft.id, phone: "254" + phone.slice(1) } },
      );
      if (error) {
        const details = await error.context?.json?.().catch(() => null);
        throw new Error(details?.error || "Could not confirm the request.");
      }
      status.textContent = data.message +
        " Your job will be published after payment is verified.";
            draft = null;
      form.reset();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });
})();
