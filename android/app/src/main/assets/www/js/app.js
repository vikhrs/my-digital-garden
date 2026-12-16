const state = {
  user: null,
  profile: null,
  privKey: null,
  publicKey: null,
  activeChat: null,
  peer: null,
  peerFingerprint: null,
  mode: "login"
};

$("#switchMode").onclick = () => {
  state.mode = state.mode === "login" ? "register" : "login";

  $("#username").classList.toggle("hidden", state.mode !== "register");
  $("#display").classList.toggle("hidden", state.mode !== "register");

  $("#authBtn").textContent =
    state.mode === "login" ? "Войти" : "Создать аккаунт";

  $("#switchMode").textContent =
    state.mode === "login"
      ? "Создать аккаунт"
      : "У меня есть аккаунт";
};

$("#authBtn").onclick = async () => {
  try {
    const email = $("#email").value.trim();
    const password = $("#password").value.trim();

    if (state.mode === "login") {
      const { error } = await sb.auth.signInWithPassword({ email, password });

      if (error) throw error;
    } else {
      const username = $("#username").value.trim().toLowerCase();
      const display = $("#display").value.trim() || username;

      if (!/^[a-z0-9_]{3,20}$/.test(username)) {
        throw new Error("Юзернейм: 3-20 символов");
      }

      const { data, error } = await sb.auth.signUp({ email, password });

      if (error) throw error;

      const userId = data.user.id;
      const identity = await CryptoBox.ensureIdentity(userId);

      const { error: profileError } = await sb
        .from("profiles")
        .insert({
          id: userId,
          username,
          display_name: display,
          public_key: identity.publicKey
        });

      if (profileError) throw profileError;

      state.privKey = identity.privateKey;
      state.publicKey = identity.publicKey;
    }

    await afterAuth();
  } catch (error) {
    $("#authErr").textContent = error.message || "Ошибка";
  }
};

$("#btnLogout").onclick = async () => {
  await sb.auth.signOut();
  location.reload();
};

$("#btnSettings").onclick = () => show("view-settings");

document.querySelectorAll(".nb").forEach(button => {
  button.onclick = () => show("view-" + button.dataset.view);
});

$("#btnBack").onclick = () => {
  state.activeChat = null;
  show("view-chats");
  loadChats();
};

$("#btnSearch").onclick = loadPeople;
$("#btnSend").onclick = sendMessage;

$("#msgInput").addEventListener("keydown", event => {
  if (event.key === "Enter") sendMessage();
});

$("#btnSaveProfile").onclick = async () => {
  try {
    await upsertProfile(state.user.id, {
      display_name: $("#setDisplay").value.trim(),
      avatar_url: $("#setAvatar").value.trim() || null
    });

    toast("Сохранено");
    await loadMe();
  } catch (error) {
    toast(error.message);
  }
};

function show(viewId) {
  ["view-chats", "view-chat", "view-settings"].forEach(view => {
    $("#" + view).classList.toggle("hidden", view !== viewId);
  });

  document.querySelectorAll(".nb").forEach(button => {
    button.classList.toggle(
      "on",
      button.dataset.view ===
        (viewId === "view-chat" ? "chats" : viewId.replace("view-", ""))
    );
  });
}

async function afterAuth() {
  const { data: { user } } = await sb.auth.getUser();

  if (!user) return;

  state.user = user;

  const profile = await getProfile(user.id);

  if (!profile) {
    await sb.auth.signOut();
    $("#authErr").textContent = "Профиль не найден";
    return;
  }

  if (profile.is_banned) {
    await sb.auth.signOut();
    $("#authErr").textContent = "Ваш аккаунт заблокирован.";
    return;
  }

  state.profile = profile;

  const identity = await CryptoBox.ensureIdentity(user.id);

  state.privKey = identity.privateKey;
  state.publicKey = identity.publicKey;

  await upsertProfile(user.id, {
    public_key: identity.publicKey
  });

  $("#auth").classList.add("hidden");
  $("#app").classList.remove("hidden");

  await loadMe();
  await loadChats();
  await loadPeople();

  heartbeat();
  setInterval(heartbeat, 30000);

  sb.channel("profile-" + user.id)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "profiles",
        filter: `id=eq.${user.id}`
      },
      async change => {
        if (change.new.is_banned) {
          await sb.auth.signOut();
          alert("Ваш аккаунт заблокирован.");
          location.reload();
        }
      }
    )
    .subscribe();

  if ("serviceWorker" in navigator) {
    try {
      await navigator.serviceWorker.register("sw.js");
    } catch (error) {
      console.warn("Service Worker не зарегистрирован:", error);
    }
  }
}

async function loadMe() {
  const profile = await getProfile(state.user.id);

  state.profile = profile;

  $("#myName").textContent = profile.display_name || profile.username;
  $("#myAv").textContent = avatar(profile);

  $("#myStatus").innerHTML =
    '<span class="online"></span> онлайн' +
    (profile.is_verified ? ' <span class="badge">✔</span>' : "");

  $("#setName").textContent = profile.display_name || profile.username;
  $("#setUsername").textContent = "@" + profile.username;
  $("#setAv").textContent = avatar(profile);
  $("#setDisplay").value = profile.display_name || "";
  $("#setAvatar").value = profile.avatar_url || "";
  $("#setBadge").classList.toggle("hidden", !profile.is_verified);
}

async function loadPeople() {
  const query = $("#search").value.trim();

  let request = sb
    .from("profiles")
    .select("id,username,display_name,avatar_url,is_verified,last_seen")
    .neq("id", state.user.id)
    .order("last_seen", { ascending: false })
    .limit(30);

  if (query) {
    request = request.ilike("username", "%" + query + "%");
  }

  const { data } = await request;

  $("#people").innerHTML = (data || [])
    .map(
      person => `
        <div class="row" data-id="${person.id}">
          <div class="av">${avatar(person)}</div>

          <div class="grow">
            <b>${esc(person.display_name || person.username)} ${badge(person)}</b>
            <small>@${esc(person.username)}</small>
          </div>

          <span class="${
            Date.now() - new Date(person.last_seen).getTime() < 65000
              ? "online"
              : "offline"
          }"></span>
        </div>
      `
    )
    .join("");

  document.querySelectorAll("#people .row").forEach(row => {
    row.onclick = () => openDm(row.dataset.id);
  });
}

async function loadChats() {
  const { data: memberships } = await sb
    .from("conversation_members")
    .select("conversation_id")
    .eq("user_id", state.user.id);

  const conversationIds = (memberships || []).map(
    membership => membership.conversation_id
  );

  if (!conversationIds.length) {
    $("#chats").innerHTML = '<div class="note">Чатов пока нет</div>';
    return;
  }

  const { data: allMembers } = await sb
    .from("conversation_members")
    .select(
      "conversation_id,user_id,profiles(username,display_name,is_verified,last_seen)"
    )
    .in("conversation_id", conversationIds);

  const seen = new Set();

  $("#chats").innerHTML = (allMembers || [])
    .filter(member => {
      if (member.user_id === state.user.id) return false;
      if (seen.has(member.conversation_id)) return false;

      seen.add(member.conversation_id);
      return true;
    })
    .map(member => {
      const profile = member.profiles || {};

      return `
        <div class="row" data-id="${member.conversation_id}">
          <div class="av">${avatar(profile)}</div>

          <div class="grow">
            <b>${esc(profile.display_name || profile.username)} ${badge(profile)}</b>
            <small>Откройте чат</small>
          </div>

          <span class="${
            Date.now() - new Date(profile.last_seen || 0).getTime() < 65000
              ? "online"
              : "offline"
          }"></span>
        </div>
      `;
    })
    .join("");

  document.querySelectorAll("#chats .row").forEach(row => {
    row.onclick = () => openChat(row.dataset.id);
  });
}

async function openDm(userId) {
  const { data: myMemberships } = await sb
    .from("conversation_members")
    .select("conversation_id")
    .eq("user_id", state.user.id);

  const { data: theirMemberships } = await sb
    .from("conversation_members")
    .select("conversation_id")
    .eq("user_id", userId);

  const existingConversation = (myMemberships || [])
    .map(member => member.conversation_id)
    .find(conversationId =>
      (theirMemberships || []).some(
        member => member.conversation_id === conversationId
      )
    );

  if (existingConversation) {
    return openChat(existingConversation);
  }

  const { data: conversation, error } = await sb
    .from("conversations")
    .insert({})
    .select()
    .single();

  if (error) return toast(error.message);

  const { error: memberError } = await sb
    .from("conversation_members")
    .insert([
      {
        conversation_id: conversation.id,
        user_id: state.user.id
      },
      {
        conversation_id: conversation.id,
        user_id: userId
      }
    ]);

  if (memberError) {
    toast(memberError.message);
    return;
  }

  openChat(conversation.id);
}

async function openChat(conversationId) {
  state.activeChat = conversationId;

  const { data: members } = await sb
    .from("conversation_members")
    .select("user_id,profiles(*)")
    .eq("conversation_id", conversationId);

  state.peer = (members || []).find(
    member => member.user_id !== state.user.id
  )?.profiles;

  const peer = state.peer || {};

  if (peer.public_key) {
    state.peerFingerprint = await CryptoBox.fingerprint(peer.public_key);
  } else {
    state.peerFingerprint = null;
  }

  $("#peerName").textContent =
    (peer.display_name || peer.username || "Чат") +
    (peer.is_verified ? " ✔" : "");

  $("#peerAv").textContent = avatar(peer);

  const online =
    Date.now() - new Date(peer.last_seen || 0).getTime() < 65000;

  const verified =
    state.peerFingerprint &&
    localStorage.getItem("gaghtia_verified_" + peer.id) ===
      state.peerFingerprint;

  $("#peerStatus").innerHTML = `
    <span class="${online ? "online" : "offline"}"></span>
    ${online ? "онлайн" : "не в сети"}

    <div style="font-size:11px;margin-top:4px;opacity:.8">
      🔑 ${
        state.peerFingerprint
          ? state.peerFingerprint.slice(0, 19) + "…"
          : "ключ недоступен"
      }
      ${verified ? "✅ подтверждён" : "⚠️ не подтверждён"}
    </div>

    ${
      state.peerFingerprint
        ? '<button id="verifyKey" style="margin-top:5px;font-size:11px;padding:5px 9px;border-radius:8px;border:1px solid #444;background:#222;color:#fff;cursor:pointer">Проверить ключ</button>'
        : ""
    }
  `;

  const verifyButton = document.getElementById("verifyKey");

  if (verifyButton) {
    verifyButton.onclick = async () => {
      const myFingerprint = await CryptoBox.fingerprint(state.publicKey);
      const peerFingerprint = state.peerFingerprint;

      const answer = prompt(
        "Сверьте отпечатки ключей с собеседником:\n\n" +
        "Ваш ключ:\n" + myFingerprint + "\n\n" +
        "Ключ собеседника:\n" + peerFingerprint + "\n\n" +
        "Если коды совпадают, введите MATCH:"
      );

      if (answer && answer.trim().toUpperCase() === "MATCH") {
        localStorage.setItem(
          "gaghtia_verified_" + state.peer.id,
          peerFingerprint
        );

        toast("Ключ собеседника подтверждён");
        openChat(state.activeChat);
      }
    };
  }

  show("view-chat");
  loadMessages();
}

async function loadMessages() {
  if (!state.activeChat) return;

  const { data: messages } = await sb
    .from("messages")
    .select("*")
    .eq("conversation_id", state.activeChat)
    .is("deleted_at", null)
    .order("created_at");

  let html = "";

  for (const message of messages || []) {
    let text = "Не удалось расшифровать";

    try {
      if (message.sender_id === state.user.id) {
        text = await CryptoBox.decryptOwnMessage(
          state.privKey,
          state.peer.public_key,
          message
        );
      } else {
        text = await CryptoBox.decryptReceivedMessage(
          state.privKey,
          message
        );
      }
    } catch (error) {
      console.warn(error);
    }

    html += `
      <div class="bubble ${message.sender_id === state.user.id ? "me" : ""}">
        ${esc(text)}

        <div class="meta">
          ${new Date(message.created_at).toLocaleString()}
        </div>
      </div>
    `;
  }

  $("#messages").innerHTML =
    html || '<div class="note">Сообщений пока нет</div>';

  $("#messages").scrollTop = 999999;
}

async function getRecoveryPub() {
  const { data } = await sb
    .from("app_settings")
    .select("value")
    .eq("key", "recovery_public_key")
    .maybeSingle();

  return data?.value || null;
}

async function sendMessage() {
  const text = $("#msgInput").value.trim();

  if (!text || !state.activeChat) return;

  if (!state.peer?.public_key) {
    toast("У собеседника нет публичного ключа");
    return;
  }

  try {
    const encrypted = await CryptoBox.encryptMessage(
      state.privKey,
      state.peer.public_key,
      text
    );

    const recoveryPublicKey = await getRecoveryPub();
    let recoveryCiphertext = null;

    if (recoveryPublicKey) {
      const rsaKey = await CryptoBox.importRsaPub(recoveryPublicKey);
      recoveryCiphertext = await CryptoBox.wrapForRsa(
        rsaKey,
        encrypted.messageKey
      );
    }

    const fingerprint = await CryptoBox.fingerprint(state.peer.public_key);

    const { error } = await sb.from("messages").insert({
      conversation_id: state.activeChat,
      sender_id: state.user.id,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      ephemeral_public_key: encrypted.ephemeralPublicKey,
      recipient_wrapped_key: encrypted.recipientWrappedKey,
      recipient_wrapped_iv: encrypted.recipientWrappedIv,
      sender_wrapped_key: encrypted.senderWrappedKey,
      sender_wrapped_iv: encrypted.senderWrappedIv,
      sender_fingerprint: fingerprint,
      recovery_ciphertext: recoveryCiphertext
    });

    if (error) return toast(error.message);

    $("#msgInput").value = "";
    loadMessages();
  } catch (error) {
    toast(error.message || "Не удалось отправить сообщение");
  }
}

sb.auth.onAuthStateChange(async event => {
  if (event === "SIGNED_IN" && !state.user) {
    await afterAuth();
  }
});
