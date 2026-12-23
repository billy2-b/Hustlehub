// cv-review.js: optional paid CV review, plus the reviewer's panel.
(() => {
  "use strict";

  const client = window.hustlehubClient;
  const home = document.getElementById("homeDashboard");
  const admin = document.getElementById("adminSection");
  if (!client || !home || !admin) return;

  const card = (html) => {
    const element = document.createElement("section");
    element.className = "activation-card";
    element.innerHTML = html;
    return element;
  };
  const line = (parent, text) => {
    const p = document.createElement("p");
    p.style.whiteSpace = "pre-wrap";
    p.textContent = text;
    parent.appendChild(p);
  };

  // ---- Job seeker ----
  const seeker = card(`
    <h3>CV review (optional): KSh 100</h3>
    <p>Get written feedback within 2 days. All jobs are free to view and
      apply for. A review does not guarantee or improve your chance of being
      hired by any listed employer. Leave out ID numbers.</p>
    <form>
      <label>Upload your CV (PDF or Word, up to 5 MB)
        <input name="file" type="file" accept=".pdf,.doc,.docx">
      </label>
      <label>Or paste your CV
        <textarea name="cv" maxlength="15000" rows="10"></textarea>
      </label>
      <label>M-Pesa number
        <input name="phone" required placeholder="0712345678" maxlength="10">
      </label>
      <button type="submit">Pay KSh 100 for review</button>
      <p role="status"></p>
    </form>
    <button type="button">Show my reviews</button>
    <div></div>`);
  home.appendChild(seeker);

  const form = seeker.querySelector("form");
  const payButton = form.querySelector("button");
  const status = form.querySelector('[role="status"]');
  const myButton = seeker.querySelector(":scope > button");
  const myList = seeker.querySelector(":scope > div");
  let draft = null; // reused if the person retries the same CV

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const cv = form.elements.cv.value.trim();
    const phone = form.elements.phone.value.trim();
    const file = form.elements.file.files[0];
    if (!file && !cv) {
      status.textContent = "Upload a file or paste your CV.";
      return;
    }
    if (file && (!/\.(pdf|docx?)$/i.test(file.name) || file.size > 5242880)) {
      status.textContent = "Use a PDF or Word file up to 5 MB.";
      return;
    }
    const signature = cv +
      (file ? `|${file.name}|${file.size}|${file.lastModified}` : "");
    if (!/^0(7|1)\d{8}$/.test(phone)) {
      status.textContent = "Enter a number starting with 07 or 01.";
      return;
    }

    payButton.disabled = true;
    status.textContent = "Saving your CV...";
    try {
      const { data: auth } = await client.auth.getUser();
      if (!auth?.user) throw new Error("Please log in first.");

      if (!draft || draft.signature !== signature || draft.user !== auth.user.id) {
        let path = null;
        if (file) {
          const type = file.name.split(".").pop().toLowerCase();
          path = `${auth.user.id}/${crypto.randomUUID()}.${type}`;
          const upload = await client.storage.from("cvs").upload(path, file);
          if (upload.error) throw upload.error;
        }
        const { data, error } = await client
          .from("cv_reviews")
          .insert({ cv_text: cv, cv_path: path })
          .select("id")
          .single();
        if (error) throw error;
        draft = { id: data.id, signature, user: auth.user.id };
      }

      status.textContent = "Requesting M-Pesa prompt...";
      const { data, error } = await client.functions.invoke(
        "mpesa-stk-push?action=cv",
        { body: { cv_id: draft.id, phone: "254" + phone.slice(1) } },
      );
      if (error) {
        const details = await error.context?.json?.().catch(() => null);
        throw new Error(
          details?.error ||
            "Could not confirm. Check your phone before trying again.",
        );
      }
      status.textContent = data.message;
      draft = null;
      form.reset();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      payButton.disabled = false;
    }
  });

  myButton.addEventListener("click", async () => {
    myList.textContent = "Loading...";
    const { data: auth } = await client.auth.getUser();
    const reviews = await client
      .from("cv_reviews")
      .select("id,feedback,created_at")
      .eq("user_id", auth?.user?.id)
      .order("created_at", { ascending: false });
    const payments = await client
      .from("job_post_payments")
      .select("job_id,status")
      .eq("user_id", auth?.user?.id);
    if (reviews.error || payments.error) {
      myList.textContent = "Could not load your reviews.";
      return;
    }
    myList.textContent = reviews.data.length ? "" : "No reviews yet.";
    reviews.data.forEach((review) => {
      const paid = payments.data.some(
        (p) => p.job_id === `cv:${review.id}` && p.status === "paid",
      );
      const date = new Date(review.created_at).toLocaleDateString("en-KE");
      line(
        myList,
        `${date}: ` +
          (review.feedback ||
            (paid ? "Paid, awaiting feedback." : "Payment not confirmed.")),
      );
    });
  });

  // ---- Reviewer (admin) ----
  const panel = card(`
    <h3>CV reviews waiting</h3>
    <button type="button">Refresh CV reviews</button>
    <p role="status"></p>
    <div></div>`);
  admin.appendChild(panel);

  const refresh = panel.querySelector("button");
  const note = panel.querySelector('[role="status"]');
  const list = panel.querySelector("div");

  async function load() {
    list.replaceChildren();
    const paid = await client
      .from("job_post_payments")
      .select("job_id")
      .eq("status", "paid")
      .like("job_id", "cv:%")
      .order("created_at", { ascending: false })
      .limit(100);
    if (paid.error) {
      note.textContent = paid.error.message;
      return;
    }
    const reviews = await client
      .from("cv_reviews")
      .select("id,cv_text,cv_path,created_at")
      .is("feedback", null)
      .in("id", paid.data.map((p) => p.job_id.slice(3)))
      .order("created_at");
    if (reviews.error) {
      note.textContent = reviews.error.message;
      return;
    }
    note.textContent = `${reviews.data.length} CV(s) waiting.`;
    reviews.data.forEach((review) => {
      const item = document.createElement("article");
      item.className = "job-card";
      const due = new Date(Date.parse(review.created_at) + 5 * 86400_000);
      line(item, `Due by ${due.toLocaleDateString("en-KE")}`);
      if (review.cv_text) line(item, review.cv_text);
      if (review.cv_path) {
        const open = document.createElement("button");
        open.type = "button";
        open.textContent = "Download CV file";
        open.addEventListener("click", async () => {
          const { data, error } = await client.storage
            .from("cvs")
            .createSignedUrl(review.cv_path, 60, { download: true });
          if (error) {
            note.textContent = error.message;
            return;
          }
          window.location.assign(data.signedUrl);
        });
        item.appendChild(open);
      }

      const feedback = document.createElement("textarea");
      feedback.rows = 8;
      feedback.placeholder = "Your feedback";
      const send = document.createElement("button");
      send.type = "button";
      send.textContent = "Send feedback";
      send.addEventListener("click", async () => {
        if (!feedback.value.trim()) return;
        send.disabled = true;
        const { data, error } = await client
          .from("cv_reviews")
          .update({ feedback: feedback.value.trim() })
          .eq("id", review.id)
          .select("id");
        if (error || !data.length) {
          note.textContent = error?.message || "Could not send feedback.";
          send.disabled = false;
          return;
        }
        await load();
      });

      item.append(feedback, send);
      list.appendChild(item);
    });
  }

  refresh.addEventListener("click", load);
})();
