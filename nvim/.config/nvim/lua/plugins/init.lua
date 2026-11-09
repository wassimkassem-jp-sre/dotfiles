return {
  -- Ctrl-h/j/k/l moves across nvim splits and tmux panes (tmux side is in
  -- ~/.config/tmux/tmux.conf). Keymaps live in lua/mappings.lua so they
  -- override NvChad's default <C-hjkl> window mappings.
  {
    "christoomey/vim-tmux-navigator",
    cmd = { "TmuxNavigateLeft", "TmuxNavigateDown", "TmuxNavigateUp", "TmuxNavigateRight" },
    init = function()
      vim.g.tmux_navigator_no_mappings = 1
    end,
  },
  -- <leader>ff also lists dotfiles (.zshrc, .github/, ...). Gitignored files
  -- and .git/ stay hidden; <leader>fa still shows everything.
  -- Every picker shows the file name first and its folder after it, dimmed,
  -- so long paths stay readable.
  {
    "nvim-telescope/telescope.nvim",
    opts = {
      defaults = {
        path_display = { "filename_first" },
      },
      pickers = {
        find_files = {
          find_command = { "rg", "--files", "--color", "never", "--hidden", "--glob", "!**/.git/*" },
        },
      },
    },
  },
  -- GitHub PRs, reviews and issues inside nvim (talks to GitHub through `gh`,
  -- so `gh auth login` must work). Everything sits under <leader>o.
  {
    "pwntester/octo.nvim",
    cmd = "Octo",
    dependencies = {
      "nvim-lua/plenary.nvim",
      "nvim-telescope/telescope.nvim",
      "nvim-tree/nvim-web-devicons",
    },
    opts = { picker = "telescope", enable_builtin = true },
    keys = {
      { "<leader>oo", "<cmd>Octo<CR>", desc = "Octo pick a command" },
      { "<leader>op", "<cmd>Octo pr list<CR>", desc = "Octo list PRs" },
      { "<leader>oc", "<cmd>Octo pr create<CR>", desc = "Octo create PR from this branch" },
      { "<leader>or", "<cmd>Octo review<CR>", desc = "Octo start or resume review" },
      { "<leader>oi", "<cmd>Octo issue list<CR>", desc = "Octo list issues" },
      { "<leader>os", "<cmd>Octo search<CR>", desc = "Octo search" },
    },
  },
  -- lazygit in a floating window. <leader>gg for the repo, <leader>gf for the
  -- current file's history. Inside it, o/e open the file in this nvim and O
  -- also opens a side-by-side diff (settings in lazygit.yml next to init.lua).
  {
    "kdheepak/lazygit.nvim",
    cmd = { "LazyGit", "LazyGitCurrentFile", "LazyGitFilterCurrentFile" },
    dependencies = { "nvim-lua/plenary.nvim" },
    keys = {
      { "<leader>gg", "<cmd>LazyGit<CR>", desc = "lazygit" },
      { "<leader>gf", "<cmd>LazyGitFilterCurrentFile<CR>", desc = "lazygit current file history" },
    },
    init = function()
      vim.g.lazygit_use_custom_config_file_path = 1
      vim.g.lazygit_config_file_path = vim.fn.stdpath "config" .. "/lazygit.yml"

      -- Called by lazygit (through `nvim --server $NVIM --remote-expr`): quit
      -- lazygit, then open `path` here, at `line` if > 0, with a side-by-side
      -- diff against HEAD if `diff` is true.
      function _G.LazygitOpen(path, diff, line)
        vim.schedule(function()
          local function lazygit_wins()
            return vim.tbl_filter(function(w)
              return vim.bo[vim.api.nvim_win_get_buf(w)].filetype == "lazygit"
            end, vim.api.nvim_list_wins())
          end
          for _, w in ipairs(lazygit_wins()) do
            local chan = vim.bo[vim.api.nvim_win_get_buf(w)].channel
            if chan and chan > 0 then pcall(vim.api.nvim_chan_send, chan, "q") end
          end
          -- lazygit closes its float when it exits; wait for that, then force it.
          vim.wait(1500, function() return #lazygit_wins() == 0 end, 20)
          for _, w in ipairs(lazygit_wins()) do pcall(vim.api.nvim_win_close, w, true) end

          vim.cmd.edit(vim.fn.fnameescape(path))
          if line and line > 0 then vim.api.nvim_win_set_cursor(0, { line, 0 }) end
          if diff then
            require("lazy").load { plugins = { "gitsigns.nvim" } }
            -- gitsigns attaches to a new buffer asynchronously; diff once it has.
            local buf = vim.api.nvim_get_current_buf()
            vim.wait(2000, function() return vim.b[buf].gitsigns_head ~= nil end, 20)
            vim.cmd "Gitsigns diffthis HEAD"
          end
        end)
        return ""
      end
    end,
  },
  -- PR-style diffs: file list on the left, side-by-side diff on the right.
  -- `review <PR>` opens `:DiffviewOpen origin/<base>...HEAD` (just the PR's changes).
  {
    "sindrets/diffview.nvim",
    cmd = { "DiffviewOpen", "DiffviewClose", "DiffviewFileHistory" },
    keys = {
      { "<leader>gd", "<cmd>DiffviewOpen<CR>", desc = "diffview uncommitted changes" },
      { "<leader>gq", "<cmd>DiffviewClose<CR>", desc = "diffview close" },
      { "<leader>gh", "<cmd>DiffviewFileHistory %<CR>", desc = "diffview current file history" },
    },
  },
  {
    "stevearc/conform.nvim",
    -- event = 'BufWritePre', -- uncomment for format on save
    opts = require "configs.conform",
  },

  -- These are some examples, uncomment them if you want to see them work!
  {
    "neovim/nvim-lspconfig",
    config = function()
      require "configs.lspconfig"
    end,
  },
  {
    "nvim-tree/nvim-tree.lua",
    opts = {
      git = {
        ignore = false, -- This stops nvim-tree from hiding git-ignored files
      },
    },
  },
  {
    'stevearc/conform.nvim',
    opts = {},
  },
  {
    "mfussenegger/nvim-dap",
    dependencies = {
      "rcarriga/nvim-dap-ui",
      "nvim-neotest/nvim-nio",
    },
    config = function()
      local dap = require("dap")
      local dapui = require("dapui")
      dapui.setup()

      dap.listeners.after.event_initialized["dapui_config"] = function()
        dapui.open()
      end
      dap.listeners.before.event_terminated["dapui_config"] = function()
        dapui.close()
      end
      dap.listeners.before.event_exited["dapui_config"] = function()
        dapui.close()
      end
    end,
  },
  {
    "mfussenegger/nvim-dap-python",
    ft = "python",
    dependencies = {
      "mfussenegger/nvim-dap",
    },
    config = function()
      -- Point to your python executable or virtual environment path
      local path = "~/.local/share/nvim/mason/packages/debugpy/venv/bin/python" 
      -- Or use "python3" if debugpy is installed globally:
      require("dap-python").setup(path)
    end,
  },
  -- test new blink
  { import = "nvchad.blink.lazyspec" },

  {
  	"nvim-treesitter/nvim-treesitter",
  	opts = {
  		ensure_installed = {
  			"vim", "lua", "vimdoc",
       "html", "css", "python",
  		},
  	},
  },
}
