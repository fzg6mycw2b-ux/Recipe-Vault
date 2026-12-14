    // ---------- FAVORITE & DELETE ----------
    function toggleFavorite(id) {
      const r = state.recipes.find(item => item.id === id);
      if (!r) return;
      r.favorite = !r.favorite;
      r.updatedAt = Date.now();
      saveRecipes();
      pushRecipeToCloud(r);
      if (state.activeRecipeId === id) {
        renderDetail();
      } else {
        renderLibrary();
      }
    }

    function openDeleteModal(id) {
      const r = state.recipes.find(item => item.id === id);
      if (!r) return;
      document.getElementById('delete-modal-text').textContent = `Are you sure you want to remove "${r.title}" from your library?`;
      document.getElementById('modal-delete').classList.remove('hidden');
    }

    function confirmDelete() {
      if (!state.activeRecipeId) return;
      const deletedId = state.activeRecipeId;
      state.recipes = state.recipes.filter(r => r.id !== deletedId);
      saveRecipes();
      pushDeleteToCloud(deletedId);
      document.getElementById('modal-delete').classList.add('hidden');
      backToLibrary();
      showToast('Recipe deleted.');
    }

