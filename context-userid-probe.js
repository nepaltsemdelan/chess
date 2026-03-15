(() => {
  const postUserId = () => {
    try {
      const id = window && window.context && window.context.user && window.context.user.id;
      const username = window && window.context && window.context.user && window.context.user.username;
      window.postMessage(
        {
          __chess_helper_type: '__CHESSCOM_CONTEXT_USER_ID__',
          userId: id || null,
          username: username || null,
        },
        '*'
      );
    } catch (_) {}
  };

  postUserId();
  setInterval(postUserId, 3000);
})();
