import { get, set } from "idb-keyval";
const $ = (s) => document.querySelector(s);
const stevenson = {
  address: "49 Stevenson St, San Francisco, CA 94105",
  door: [665, 190],
};
const escape = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
async function photo(file, receipt) {
  const img = await createImageBitmap(file);
  const c = document.createElement("canvas"),
    ctx = c.getContext("2d");
  const ratio = Math.min(
    1,
    (receipt ? 1900 : 950) / Math.max(img.width, img.height),
  );
  c.width = img.width * ratio;
  c.height = img.height * ratio;
  if (!receipt) ctx.filter = "saturate(1.2) contrast(1.05)";
  ctx.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c.toDataURL("image/jpeg", 0.88);
}
async function readReceipt(url) {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr/tesseract-core-lstm.wasm.js",
    langPath: location.origin + "/ocr",
    errorHandler: () => {},
  });
  try {
    const { data } = await worker.recognize(url);
    return data.text
      .split("\n")
      .filter(
        (line) =>
          /\d+[.,]\d{2}/.test(line) &&
          !/\b(tax|total|subtotal|tip|cash|change|balance|visa|discount|payment)\b/i.test(
            line,
          ),
      )
      .map((s) =>
        s
          .replace(/^\s*\d+\s*[xX]?\s+/, "")
          .replace(/\s*[$]?\d+[.,]\d{2}.*$/, "")
          .replace(/^[^a-z0-9(]+/i, "")
          .trim(),
      )
      .filter((s) => s.replace(/[^a-z]/gi, "").length >= 2);
  } finally {
    await worker.terminate();
  }
}
export function journal(icons, position, renderPlaces) {
  const modal = $("dialog"),
    section = $("section");
  let entries = [],
    places = [];
  const ready = Promise.all([
    get("meals"),
    get("seeded"),
    fetch("/seed.json")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ])
    .then(async ([rows, seeded, seed]) => {
      const stored = rows || [];
      let meals = stored.map(({ receipt, ...m }) => m);
      let changed = stored.some((m) => m.receipt);
      if (seed && seed.version !== seeded) {
        for (const item of seed.items) {
          if (
            !meals.some(
              (m) => m.name === item.name && m.restaurant === item.restaurant,
            )
          )
            meals.push({ ...item, id: crypto.randomUUID() });
        }
        await set("seeded", seed.version);
        changed = true;
      }
      if (changed) await set("meals", meals);
      refresh(meals);
    })
    .catch(() => {
      entries = null;
      $("#count").textContent = "!";
    });
  function refresh(rows) {
    entries = rows;
    $("#count").textContent = rows.length;
    places = [];
    for (const m of rows) {
      let p = places.find((p) => p.name === m.restaurant);
      if (!p) {
        p = { name: m.restaurant, door: m.position || [...position] };
        if (m.restaurant === "Yank Sing · Stevenson")
          Object.assign(p, stevenson);
        places.push(p);
      }
      p.address ||= m.address;
    }
    renderPlaces(places);
  }
  function show(html) {
    section.innerHTML = html;
    icons();
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
  }
  $("#close").onclick = () => modal.close();
  modal.onclick = (e) => {
    if (e.target === modal) modal.close();
  };
  $("#log").onclick = () => log();
  $("#add").onclick = () => form();
  async function importVisit(file) {
    if (!file) return;
    const status = $("#importStatus");
    try {
      const {
        restaurant,
        address,
        menuPhoto,
        items,
        receipt,
        photo,
        position: point,
      } = JSON.parse(await file.text());
      const jpeg = (s) =>
        typeof s === "string" &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(s);
      const valid = (s) => typeof s === "string" && s.trim() && s.length <= 100;
      if (
        !valid(restaurant) ||
        !Array.isArray(items) ||
        !items.length ||
        (address !== undefined && !valid(address)) ||
        (menuPhoto !== undefined && !jpeg(menuPhoto)) ||
        (receipt !== undefined && !jpeg(receipt)) ||
        (photo !== undefined && !jpeg(photo)) ||
        (!menuPhoto && !(receipt && photo)) ||
        !Array.isArray(point) ||
        point.length !== 2 ||
        !point.every(Number.isFinite)
      )
        throw Error();
      const rows = items.map(({ name, again, food }) => {
        if (!valid(name) || typeof again !== "boolean" || (food && !jpeg(food)))
          throw Error();
        return {
          id: crypto.randomUUID(),
          restaurant,
          address,
          menuPhoto,
          name,
          again,
          food: food || null,
          photo,
          position: point,
        };
      });
      if (
        entries.some(
          (m) =>
            m.restaurant === restaurant &&
            items.some((it) => it.name === m.name),
        )
      ) {
        status.textContent = "This visit is already in your log.";
        return;
      }
      const next = [...rows, ...entries];
      await set("meals", next);
      refresh(next);
      log(restaurant);
    } catch {
      status.textContent =
        "Could not import this visit. Choose a Bite Bay visit file.";
    }
  }
  async function log(restaurant) {
    await ready;
    if (!entries)
      return show(
        "<h2>Storage unavailable</h2>Enable browser storage to use your food log.",
      );
    const rows = restaurant
      ? entries.filter((m) => m.restaurant === restaurant)
      : entries;
    const shot = restaurant && rows.find((m) => m.photo)?.photo;
    const menuPhoto = restaurant && rows.find((m) => m.menuPhoto)?.menuPhoto;
    const address = places.find((p) => p.name === restaurant)?.address;
    show(`<h2>${restaurant ? escape(restaurant) : "Food log"}</h2>
    ${address ? `<p>${escape(address)}</p>` : ""}
    ${shot ? `<img class="scene" alt="Table photo" src="${shot}">` : ""}
    ${menuPhoto ? `<details><summary>View menu</summary><img class="scene" alt="Restaurant menu" src="${menuPhoto}"></details>` : ""}
    ${
      rows.length
        ? rows
            .map(
              (
                m,
              ) => `<button class="row"><span class="thumb">${m.food ? `<img src="${m.food}" alt="">` : '<i data-lucide="utensils"></i>'}</span>
    <div>${escape(m.name)}${restaurant ? "" : `<small>${escape(m.restaurant)}</small>`}<small class="${m.again ? "yes" : "no"}">${m.again ? "Would" : "Wouldn’t"} order again</small></div><i data-lucide="pencil"></i></button>`,
            )
            .join("")
        : "<p>Tap a spot on the map to log your first dish there.</p>"
    }
    <button class="primary wide" id="new"><i data-lucide="plus"></i>Log food</button>
    ${restaurant ? "" : `<button class="wide" id="importVisit">Import visit</button><input type="file" hidden id="visit" accept=".json"><small id="importStatus" role="status"></small>`}`);
    section
      .querySelectorAll(".row")
      .forEach((el, i) => (el.onclick = () => form(rows[i])));
    $("#new").onclick = () => form({ restaurant });
    if (!restaurant) {
      $("#importVisit").onclick = () => $("#visit").click();
      $("#visit").onchange = (e) => importVisit(e.target.files[0]);
    }
  }
  function form(meal = {}) {
    const draft = { ...meal };
    show(`<h2>${meal.id ? "Edit entry" : "Log food"}</h2>
 <form>
 <label>Food name<span class="namerow"><input required name="dish" maxlength="100" placeholder="What did you order?" value="${escape(meal.name || "")}"><button type="button" id="dishRate" class="rate ${(meal.again ?? true) ? "yes" : "no"}"></button></span></label>
 <div id="suggestions"></div>
 <label>Restaurant<input name="restaurant" maxlength="100" required list="places" placeholder="Choose or type a restaurant" value="${escape(meal.restaurant || "")}"></label>
 <datalist id="places">${places.map((p) => `<option value="${escape(p.name)}">`).join("")}</datalist>
 <div class="uploads">${["food", "receipt"].map((type, i) => `<div><label><input type="file" id="${type}" accept="image/*"><i data-lucide="${i ? "receipt-text" : "camera"}"></i>${i ? "Scan receipt" : "Food photo"}</label><div class="preview"></div></div>`).join("")}</div>
 <small id="status" role="status"></small>
 <button class="primary wide" type="submit">Save entry</button>
 ${meal.id ? '<button type="button" id="delete"><i data-lucide="trash-2"></i>Delete entry</button>' : ""}
 </form>`);
    const f = $("form"),
      status = $("#status"),
      save = f.querySelector("[type=submit]"),
      suggestions = $("#suggestions");
    let pending = 0;
    const scanned = [];
    let dishAgain = meal.again ?? true;
    const dishRate = f.querySelector("#dishRate");
    function renderDishRate() {
      dishRate.className = `rate ${dishAgain ? "yes" : "no"}`;
      dishRate.title = dishAgain ? "Would order again" : "Wouldn’t order again";
      dishRate.innerHTML = `<i data-lucide="${dishAgain ? "check" : "x"}"></i>`;
      icons();
    }
    dishRate.onclick = () => {
      dishAgain = !dishAgain;
      renderDishRate();
    };
    renderDishRate();
    function renderScanned() {
      suggestions.replaceChildren();
      for (const [i, item] of scanned.entries()) {
        const row = document.createElement("div");
        row.className = "scanrow";
        const name = document.createElement("input");
        name.value = item.name;
        name.maxLength = 100;
        name.setAttribute("aria-label", "Dish name");
        name.oninput = () => (item.name = name.value);
        const rate = document.createElement("button");
        rate.type = "button";
        rate.className = `rate ${item.again ? "yes" : "no"}`;
        rate.title = item.again ? "Would order again" : "Wouldn’t order again";
        rate.innerHTML = `<i data-lucide="${item.again ? "check" : "x"}"></i>`;
        rate.onclick = () => {
          item.again = !item.again;
          renderScanned();
        };
        const del = document.createElement("button");
        del.type = "button";
        del.className = "delrow";
        del.title = "Remove this dish";
        del.innerHTML = '<i data-lucide="trash-2"></i>';
        del.onclick = () => {
          scanned.splice(i, 1);
          renderScanned();
        };
        row.append(name, rate, del);
        suggestions.append(row);
      }
      icons();
      f.dish.required = scanned.length === 0;
    }
    for (const type of ["food", "receipt"]) {
      const input = f.querySelector("#" + type),
        preview = input.parentNode.nextElementSibling;
      function render() {
        preview.innerHTML = draft[type]
          ? `<button type="button" class="view"><img src="${draft[type]}" alt="View ${type}"></button><button type="button" class="remove">Remove</button>`
          : "";
        if (draft[type]) {
          preview.querySelector(".view").onclick = () =>
            preview.classList.toggle("expanded");
          preview.querySelector(".remove").onclick = () => {
            delete draft[type];
            input.value = "";
            render();
            if (type === "receipt") {
              scanned.length = 0;
              renderScanned();
              status.textContent = "";
            }
          };
        }
      }
      render();
      input.onchange = async () => {
        const file = input.files[0];
        if (!file) return;
        pending++;
        save.disabled = true;
        input.disabled = true;
        try {
          const url = await photo(file, type === "receipt");
          draft[type] = url;
          render();
          if (type === "receipt") {
            scanned.length = 0;
            renderScanned();
            status.textContent = "Reading receipt on this device…";
            const items = await readReceipt(url);
            if (draft.receipt !== url) return;
            scanned.push(...items.map((name) => ({ name, again: true })));
            renderScanned();
            status.textContent = items.length
              ? "Edit each dish, tap the icon to change its rating, or remove it."
              : "No dishes detected. Enter the food name above.";
          }
        } catch {
          status.textContent =
            type === "receipt" && draft.receipt
              ? "Could not scan. Enter the dish manually."
              : "Could not open this image. Try JPEG or PNG.";
        } finally {
          input.disabled = false;
          save.disabled = --pending > 0;
        }
      };
    }
    async function write(next) {
      save.disabled = true;
      try {
        await set("meals", next);
        refresh(next);
        log();
      } catch {
        status.textContent = "Could not save. Check available browser storage.";
        save.disabled = false;
      }
    }
    if (meal.id)
      $("#delete").onclick = () => {
        if (confirm("Delete this entry?"))
          write(entries.filter((m) => m.id !== meal.id));
      };
    f.onsubmit = async (e) => {
      e.preventDefault();
      await ready;
      if (!entries) {
        status.textContent = "Browser storage is unavailable.";
        return;
      }
      if (pending) return;
      const name = f.dish.value.trim(),
        restaurant = f.restaurant.value.trim();
      if (!restaurant) {
        status.textContent = "Add a restaurant.";
        return;
      }
      const base = {
        ...draft,
        restaurant,
        position: places.find((p) => p.name === restaurant)?.door ||
          draft.position || [...position],
      };
      delete base.id;
      delete base.receipt;
      const rows = [];
      if (name)
        rows.push({
          ...base,
          id: draft.id || crypto.randomUUID(),
          name,
          again: dishAgain,
        });
      for (const it of scanned) {
        const dish = it.name.trim();
        if (dish && dish !== name)
          rows.push({
            ...base,
            id: crypto.randomUUID(),
            name: dish,
            again: it.again,
          });
      }
      if (!rows.length) {
        status.textContent = "Add at least one dish.";
        return;
      }
      await write(
        meal.id
          ? entries
              .map((m) => (m.id === meal.id ? rows[0] : m))
              .concat(rows.slice(1))
          : [...rows, ...entries],
      );
    };
  }
  return (p) => log(p.name);
}
