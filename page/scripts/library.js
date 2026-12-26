    async function loadMyLibrary() {
      const r = await fetch('/api/steam/library');
      if (r.ok) {
        const d = await r.json();
        myLibrary = d.games || [];
        libraryPrivate = Boolean(d.isPrivate);
        libraryError = d.apiError || '';
      }
    }
