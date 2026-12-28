on run argv
    set expectedApp to item 1 of argv
    set decision to item 2 of argv
    set candidateNames to {expectedApp, "UserNotificationCenter", "CoreServicesUIAgent"}
    tell application "System Events"
        repeat with p in (get application processes)
            if candidateNames contains (name of p as text) then
            try
                repeat with w in (get windows of p)
                    set texts to (value of every static text of w) as text
                    if texts contains expectedApp and texts contains "network volume" then
                        repeat with b in (get buttons of w)
                            set labelText to name of b as text
                            if labelText is decision or (decision is "Don't Allow" and labelText is "Don’t Allow") then
                                click b
                                return decision
                            end if
                        end repeat
                    end if
                end repeat
            end try
            end if
        end repeat
    end tell
end run
