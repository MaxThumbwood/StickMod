import { Terraria } from './../../TL/ModImports.js';

// Terraria scans only Recipe.maxRecipes entries in the crafting and Guide menus,
// even if the recipe table has grown. Extend those two scans after the game runs
// its normal logic. Use the game's own eligibility checks, including recipe groups.
// Inspired by Bunny Loader's beyond-max recipe handling; no game data is replaced.
let installed = false;
let craftErrorLogged = false;
let guideErrorLogged = false;

function reportOnce(which, error) {
    if (which === 'craft') {
        if (craftErrorLogged) return;
        craftErrorLogged = true;
    } else {
        if (guideErrorLogged) return;
        guideErrorLogged = true;
    }
    tl.log('[Stick] recipe overflow ' + which + ' fix failed: ' + error);
}

function grow(holder, name, size) {
    const array = holder[name];
    if (array && array.length < size) holder[name] = array.cloneResized(size);
}

export function InitRecipeOverflowFix() {
    if (installed) return;
    installed = true;
    const Recipe = Terraria.Recipe;
    const Main = Terraria.Main;
    const max = Number(Recipe.maxRecipes);
    if (!Number.isFinite(max) || max <= 0) {
        tl.log('[Stick] recipe overflow fix disabled: Recipe.maxRecipes unavailable');
        return;
    }

    Recipe['void FindRecipes(bool canDelayCheck)'].hook((original, canDelayCheck) => {
        let previous = 0;
        const hasOverflow = !canDelayCheck && Recipe.numRecipes > max;
        if (hasOverflow) {
            try {
                grow(Main, 'availableRecipe', Recipe.numRecipes);
                grow(Main, 'availableRecipeY', Recipe.numRecipes);
                previous = Main.availableRecipe[Main.focusRecipe];
            } catch (e) { reportOnce('craft', e); }
        }
        const result = original(canDelayCheck);
        if (!hasOverflow) return result;
        try {
            const present = new Set();
            for (let i = 0; i < Main.numAvailableRecipes; i++) present.add(Main.availableRecipe[i]);
            const player = Main.LocalPlayer;
            Recipe.CollectItemsToCraftWithFrom(player);
            for (let i = max; i < Recipe.numRecipes; i++) {
                const recipe = Main.recipe[i];
                if (!recipe || !recipe.createItem || recipe.createItem.type === 0) continue;
                if (!present.has(i) && Recipe.PlayerMeetsTileRequirements(player, recipe) &&
                    Recipe.PlayerMeetsEnvironmentConditions(player, recipe) &&
                    Recipe['bool CollectedEnoughItemsToCraft(Recipe recipe)'](recipe)) {
                    Recipe.AddToAvailableRecipes(i);
                }
            }
            Recipe.TryRefocusingRecipe(previous);
        } catch (e) { reportOnce('craft', e); }
        return result;
    });

    const GuidePopup = new NativeClass('', 'GUICraftGuidePopup');
    const GUIInstance = new NativeClass('', 'GUIInstance');
    GuidePopup['void FindRecipes()'].hook((original, popup) => {
        const result = original(popup);
        if (Recipe.numRecipes <= max) return result;
        try {
            const gui = GUIInstance.Active;
            const guide = gui && gui.GUICraftGuide;
            const item = guide && guide.guideItem;
            if (!item || item.type <= 0 || item.stack <= 0) return result;
            grow(popup, 'availableGuideRecipe', Recipe.numRecipes);
            const found = popup.availableGuideRecipe;
            const present = new Set();
            for (let i = 0; i < popup.numAvailableGuideRecipes; i++) present.add(found[i]);
            for (let i = max; i < Recipe.numRecipes; i++) {
                const recipe = Main.recipe[i];
                if (!recipe || !recipe.createItem || recipe.createItem.type === 0 || present.has(i)) continue;
                const ingredients = recipe.requiredItemQuickLookup;
                for (let j = 0; j < ingredients.length; j++) {
                    const entry = ingredients[j];
                    if (entry.itemIdOrRecipeGroup === 0) break;
                    if (entry.Matches(item.type)) {
                        found[popup.numAvailableGuideRecipes] = i;
                        popup.numAvailableGuideRecipes++;
                        break;
                    }
                }
            }
        } catch (e) { reportOnce('guide', e); }
        return result;
    });
}
