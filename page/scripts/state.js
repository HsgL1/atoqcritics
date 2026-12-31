    const CRITERIA = [
      { key: 'gameplay', label: 'Геймплей' },
      { key: 'visuals', label: 'Визуал' },
      { key: 'narrative', label: 'Нарратив' },
      { key: 'audio', label: 'Аудио' },
      { key: 'emotions', label: 'Эмоции' }
    ];
    const EMOJI_PALETTE = ['🔥', '❤️', '😂', '🤯', '💯', '👑', '🐐', '🗿', '💀', '🤡', '🤮', '💩', '😢', '⚡', '🎯', '🫡'];

    let currentUser = null, users = [], reviews = [], myLibrary = [], libraryPrivate = false, libraryError = '';
    let notifications = [], notifFilter = 'all', notifOpen = false;
    let gamesSubTab = 'best', gamesCatFilter = 'all', gamesSelectedGenres = new Set(), gamesSelectedTags = new Set(), gamesSelectedCommunityTags = new Set(), gamesFiltersOpen = false, gamesShowAllTags = false;
    let userGameLists = [], profileSubTab = 'reviews', profileListSort = 'custom', selectedSwapListId = null, modalMode = 'review';
    let activeView = 'home', profileUserId = null, searchTab = 'all', selectedGame = null, editingReviewId = null, prefetchedRatings = null, lastPublishedReviewId = null;
    let lastDisplayedGames = [];
    let modalScores = { gameplay: 16, visuals: 16, narrative: 16, audio: 16, emotions: 16 };
    let modalNoNarrative = false;
    let openComments = {}, replyingTo = {}, lastAddedCommentId = null, openEmojiPickerId = null, lastAnimatedReaction = null, searchTimer = null, feedVisibleCount = 20;
