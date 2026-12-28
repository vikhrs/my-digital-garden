# ArevChat: исходный мессенджер на Vivo

Веб-клиент восстановлен на основе afe43c8cc48ab89efbf2d999ef36837e232c60cd. Серверный установщик: server-tools/ArevChat-Server-Update.sh (обновление существующего Vivo API v6). Существующая БД сохраняется. Проверка: GET /health должен вернуть originalPort:1.

GitHub Pages публикует только веб-файлы по allowlist workflow. Старые Supabase и Android исходники сохранены исторически; веб-клиент использует клиент Vivo. Реальные WebRTC звонки, системный push и отдельный Android клиент требуют физической проверки.
