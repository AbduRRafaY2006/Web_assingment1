// Clinic Queue Demonstrator - Assignment 2.
// Data now lives in a SQLite database and is loaded from api.php with fetch().

// ---------- State (filled from the server) ----------
let tickets = [];
let avgMinutes = 8;
let isStaff = document.body.dataset.role === "staff";

const csrfToken = document.querySelector('meta[name="csrf-token"]').content;

// ---------- Element references ----------
const staffForm = document.getElementById("staff-form");
const staffPin = document.getElementById("staff-pin");
const signOutButton = document.getElementById("sign-out");
const staffLoginMessage = document.getElementById("staff-login-message");
const issueForm = document.getElementById("issue-form");
const issueMessage = document.getElementById("issue-message");
const checkForm = document.getElementById("check-form");
const checkMessage = document.getElementById("check-message");
const nowServing = document.getElementById("now-serving");
const avgInput = document.getElementById("avg-minutes");
const avgMessage = document.getElementById("avg-message");
const callNextButton = document.getElementById("call-next");
const staffMessage = document.getElementById("staff-message");
const filterStatus = document.getElementById("filter-status");
const filterSearch = document.getElementById("filter-search");
const queueBody = document.getElementById("queue-body");
const updatedText = document.getElementById("updated");

// ---------- Server calls ----------

// GET or POST to api.php. Throws an Error with the server's message on failure.
async function api(action, body) {
  const options = body === undefined
    ? { method: "GET" }
    : {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify(body)
      };

  const response = await fetch("api.php?action=" + action, options);
  const data = await response.json().catch(function () { return {}; });
  if (!response.ok) {
    throw new Error(data.error || "Request failed (" + response.status + ").");
  }
  return data;
}

// Load the queue from the server and redraw (no page reload).
async function loadQueue() {
  try {
    const data = await api("list");
    tickets = data.tickets.map(function (t) {
      t.issuedAt = new Date(t.issuedAt);
      return t;
    });
    avgMinutes = data.avgMinutes;
    isStaff = data.isStaff;
    if (document.activeElement !== avgInput) {
      avgInput.value = avgMinutes;
    }
    setRole(isStaff);
    render();
  } catch (error) {
    updatedText.textContent = "Could not load the queue: " + error.message;
    updatedText.className = "small message error";
  }
}

// Run a POST action, then reload the queue. Shows errors in the given element.
async function runAction(action, body, messageElement, successText) {
  try {
    await api(action, body);
    if (successText) {
      showMessage(messageElement, successText, "ok");
    }
    await loadQueue();
  } catch (error) {
    showMessage(messageElement, error.message, "error");
  }
}

// ---------- Helpers ----------
function tokenLabel(ticket) {
  return "A-" + ticket.number;
}

function formatTime(date) {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// Waiting tickets in service order: priority first, then earliest issued.
function waitingList() {
  return tickets
    .filter(function (t) { return t.status === "waiting"; })
    .sort(function (a, b) {
      if (a.priority !== b.priority) {
        return a.priority ? -1 : 1;
      }
      return a.issuedAt - b.issuedAt;
    });
}

// Estimated wait in minutes: position in line x average minutes.
function estimateWait(ticket) {
  const position = waitingList().indexOf(ticket);
  if (position === -1) {
    return null;
  }
  return (position + 1) * avgMinutes;
}

function showMessage(element, text, type) {
  element.textContent = text;
  element.className = "message" + (type ? " " + type : "");
}

function setRole(staff) {
  document.body.dataset.role = staff ? "staff" : "patient";
  document.getElementById("role-label").textContent = "Viewing as " + (staff ? "Staff" : "Patient");
  avgInput.readOnly = !staff;
  avgInput.setAttribute("aria-readonly", String(!staff));
}

// ---------- Rendering ----------
// All user data is written with textContent, so it is never run as HTML.
function renderNowServing() {
  const called = tickets.filter(function (t) { return t.status === "called"; });
  if (called.length === 0) {
    nowServing.textContent = "No one has been called yet.";
  } else {
    nowServing.textContent = called.map(tokenLabel).join(", ");
  }
}

function makeCell(row, label, text) {
  const td = document.createElement("td");
  td.dataset.label = label;
  td.textContent = text;
  row.appendChild(td);
  return td;
}

function makeButton(parent, text, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  if (className) {
    button.className = className;
  }
  button.addEventListener("click", onClick);
  parent.appendChild(button);
}

function setStatus(ticket, newStatus) {
  runAction("status", { number: ticket.number, status: newStatus }, staffMessage);
}

function renderQueue() {
  const statusFilter = filterStatus.value;
  const search = filterSearch.value.trim().toLowerCase();

  const visible = tickets.filter(function (t) {
    const matchesStatus = statusFilter === "all" || t.status === statusFilter;
    const text = (tokenLabel(t) + " " + t.initials).toLowerCase();
    return matchesStatus && text.includes(search);
  });

  queueBody.innerHTML = "";

  // Empty state
  if (visible.length === 0) {
    const row = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 7;
    td.className = "empty";
    td.textContent = "No tokens match. Change the filter or get a new token.";
    row.appendChild(td);
    queueBody.appendChild(row);
    return;
  }

  visible.forEach(function (ticket) {
    const row = document.createElement("tr");

    makeCell(row, "Token", tokenLabel(ticket) + (ticket.mine ? " (yours)" : ""));
    makeCell(row, "Initials", ticket.initials);
    makeCell(row, "Visit", ticket.visit);

    const statusCell = makeCell(row, "Status", ticket.status);
    statusCell.className = "status status-" + ticket.status;
    if (ticket.priority && ticket.status === "waiting") {
      const tag = document.createElement("span");
      tag.className = "priority";
      tag.textContent = "Priority";
      statusCell.appendChild(tag);
    }

    makeCell(row, "Issued", formatTime(ticket.issuedAt));

    const wait = estimateWait(ticket);
    makeCell(row, "Estimated wait", wait === null ? "-" : "about " + wait + " min");

    const actions = document.createElement("td");
    actions.className = "actions";
    if (isStaff) {
      if (ticket.status === "waiting") {
        makeButton(actions, "Call", "", function () { setStatus(ticket, "called"); });
        makeButton(actions, ticket.priority ? "Remove priority" : "Make priority", "secondary",
          function () { runAction("priority", { number: ticket.number }, staffMessage); });
        makeButton(actions, "Cancel", "danger", function () { setStatus(ticket, "cancelled"); });
      } else if (ticket.status === "called") {
        makeButton(actions, "Mark done", "", function () { setStatus(ticket, "done"); });
        makeButton(actions, "Cancel", "danger", function () { setStatus(ticket, "cancelled"); });
      } else {
        makeButton(actions, "Delete", "danger", function () {
          if (confirm("Delete " + tokenLabel(ticket) + "?")) {
            runAction("delete", { number: ticket.number }, staffMessage, tokenLabel(ticket) + " deleted.");
          }
        });
      }
    } else if (ticket.mine && ticket.status === "waiting") {
      // Patients can only cancel their own token (checked again on the server).
      makeButton(actions, "Cancel my token", "danger", function () {
        runAction("status", { number: ticket.number, status: "cancelled" }, issueMessage,
          tokenLabel(ticket) + " cancelled.");
      });
    }
    row.appendChild(actions);

    queueBody.appendChild(row);
  });
}

function render() {
  renderNowServing();
  renderQueue();
  updatedText.textContent = "Last updated " + formatTime(new Date()) + " (refreshes every 10 seconds)";
  updatedText.className = "small";
}

// ---------- Events ----------

// Staff sign in / sign out (checked on the server with a session).
staffForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  await runAction("login", { pin: staffPin.value }, staffLoginMessage, "Signed in as staff.");
  staffPin.value = "";
});

signOutButton.addEventListener("click", function () {
  runAction("logout", {}, staffLoginMessage, "Signed out.");
});

// Issue a token.
issueForm.addEventListener("submit", async function (event) {
  event.preventDefault();

  const initials = document.getElementById("initials").value.trim().toUpperCase();
  const visit = document.getElementById("visit").value;

  // Quick browser check; the server validates again.
  if (!/^[A-Z]{2,3}$/.test(initials) || visit === "") {
    showMessage(issueMessage, "Enter 2 or 3 letters and choose a visit type.", "error");
    return;
  }

  showMessage(issueMessage, "Getting your token...", "");
  try {
    const data = await api("issue", { initials: initials, visit: visit });
    issueForm.reset();
    await loadQueue();
    const ticket = tickets.find(function (t) { return t.number === data.number; });
    showMessage(issueMessage,
      "Your token is A-" + data.number + ". Estimated wait: about " + estimateWait(ticket) + " min.", "ok");
  } catch (error) {
    showMessage(issueMessage, error.message, "error");
  }
});

// Check a token and show its position and estimated wait.
checkForm.addEventListener("submit", async function (event) {
  event.preventDefault();

  const value = document.getElementById("token-number").value;
  if (value === "") {
    showMessage(checkMessage, "Enter a token number.", "error");
    return;
  }

  showMessage(checkMessage, "Checking...", "");
  await loadQueue(); // get the latest data first

  const number = Number(value);
  const ticket = tickets.find(function (t) { return t.number === number; });
  if (!ticket) {
    showMessage(checkMessage, "Token A-" + number + " was not found.", "error");
    return;
  }

  if (ticket.status === "waiting") {
    const position = waitingList().indexOf(ticket) + 1;
    showMessage(checkMessage,
      tokenLabel(ticket) + " is number " + position + " in line. Estimated wait: about " +
      estimateWait(ticket) + " min.", "ok");
  } else {
    showMessage(checkMessage, tokenLabel(ticket) + " is " + ticket.status + ".", "");
  }
});

// Staff: change the average minutes.
avgInput.addEventListener("change", function () {
  if (!isStaff) {
    avgInput.value = avgMinutes;
    return;
  }
  runAction("avg", { minutes: avgInput.value }, avgMessage, "Estimates updated.");
});

// Staff: call the next waiting patient (priority first).
callNextButton.addEventListener("click", async function () {
  await loadQueue();
  const next = waitingList()[0];
  if (!next) {
    showMessage(staffMessage, "Nobody is waiting.", "error");
    return;
  }
  runAction("status", { number: next.number, status: "called" }, staffMessage,
    "Calling " + tokenLabel(next) + ".");
});

// Filtering. The chosen status filter is saved in localStorage (non-sensitive preference).
filterStatus.value = localStorage.getItem("queueFilter") || "all";
filterStatus.addEventListener("change", function () {
  localStorage.setItem("queueFilter", filterStatus.value);
  renderQueue();
});
filterSearch.addEventListener("input", renderQueue);

// ---------- Start ----------
setRole(isStaff);
loadQueue();
setInterval(loadQueue, 10000); // poll the server every 10 seconds
