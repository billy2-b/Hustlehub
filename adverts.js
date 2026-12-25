// adverts.js: admin uploads banners; signed-in users see current ones.
(() => {
  "use strict";

  const client = window.hustlehubClient;
  const home = document.getElementById("homeDashboard");
  const jobs = document.getElementById("jobs");
  const admin = document.getElementById("adminSection");
  if (!client || !home || !jobs || !admin) return;

  const element = (tag, text, parent) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  };
  const urlOf = (path) =>
    client.storage.from("ads").getPublicUrl(path).data.publicUrl;
  const today = () =>
    new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });

  // ---- Display areas ----
  const areas = [home, jobs].map((page) => element("section", "", page));

  const banner = (advert, parent) => {
    const card = element("div", "", parent);
    element("small", "Advertisement", card);
    const link = element("a", "", card);
    link.href = advert.link_url;
    link.target = "_blank";
    link.rel = "noopener noreferrer sponsored";
    const image = element("img", "", link);
    image.src = urlOf(advert.image_path);
    image.alt = advert.sponsor;
    image.style.cssText = "display:block;width:100%;height:auto";
  };

  async function show() {
    const { data, error } = await client
      .from("adverts")
      .select("*")
      .gte("ends_on", today())
      .order("created_at", { ascending: false })
      .limit(3);
    areas.forEach((area) => {
      area.replaceChildren();
      if (!error) (data || []).forEach((advert) => banner(advert, area));
    });
  }

  // ---- Admin upload ----
  const panel = element("section", "", admin);
  panel.className = "activation-card";
  panel.innerHTML = `
    <h3>Adverts</h3>
    <form>
      <label>Sponsor name <input name="sponsor" required></label>
      <label>Sponsor website
        <input name="link" type="url" required placeholder="https://"></label>
      <label>Last day to show <input name="ends" type="date" required></label>
      <label>Banner image (JPG or PNG, up to 2 MB)
        <input name="image" type="file" accept="image/png,image/jpeg" required>
      </label>
      <button type="submit">Upload advert</button>
      <p role="status"></p>
    </form>
    <button type="button">Show all adverts</button>
    <div></div>`;

  const form = panel.querySelector("form");
  const upload = form.querySelector("button");
  const status = form.querySelector('[role="status"]');
  const listButton = panel.querySelector(":scope > button");
  const list = panel.querySelector(":scope > div");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = form.elements.image.files[0];
    const link = form.elements.link.value.trim();
    if (!/^https?:\/\//i.test(link)) {
      status.textContent = "The link must start with http:// or https://";
      return;
    }
    if (!["image/png", "image/jpeg"].includes(file.type) ||
        file.size > 2097152) {
      status.textContent = "Use a JPG or PNG up to 2 MB.";
      return;
    }
    upload.disabled = true;
    status.textContent = "Uploading...";
    const path = crypto.randomUUID() +
      (file.type === "image/png" ? ".png" : ".jpg");
    let { error } = await client.storage.from("ads").upload(path, file);
    if (!error) {
      ({ error } = await client.from("adverts").insert({
        sponsor: form.elements.sponsor.value.trim(),
        link_url: link,
        ends_on: form.elements.ends.value,
        image_path: path,
      }));
    }
    upload.disabled = false;
    status.textContent = error ? error.message : "Advert uploaded.";
    if (!error) {
      form.reset();
      show();
    }
  });

  async function loadList() {
    const { data, error } = await client
      .from("adverts")
      .select("*")
      .order("ends_on");
    list.replaceChildren();
    if (error) {
      list.textContent = error.message;
      return;
    }
    if (!data.length) list.textContent = "No adverts yet.";
    data.forEach((advert) => {
      const row = element("p", `${advert.sponsor}, until ${advert.ends_on} `,
        list);
      const remove = element("button", "Remove", row);
      remove.type = "button";
      remove.addEventListener("click", async () => {
        const result = await client
          .from("adverts").delete().eq("id", advert.id);
        if (result.error) {
          status.textContent = result.error.message;
          return;
        }
        await client.storage.from("ads").remove([advert.image_path]);
        await loadList();
        show();
      });
    });
  }

  listButton.addEventListener("click", loadList);
  client.auth.onAuthStateChange(() => setTimeout(show, 0));
})();
