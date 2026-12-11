Do you need a currentsong.txt for Stage Tour? I've got you.

It's just reads Player.log and write a currentsong.txt. Nothing less, nothing more.

Pre-Requriements: [NodeJS v26.15.0](https://nodejs.org/en/download)

1. Download package from [Releases](https://github.com/enerbewow/Stage-Tour-Current-Song/releases)
2. UnZip it.
3. Configure your Player.log folder or your currentsong.txt output folder in the settings.txt file. - by default it's in "*%USERPROFILE%\AppData\LocalLow\RedOctane Games\Stage Tour*"
4. Run "*run.bat*" file
5. Now you should have a "currentsong.txt" when you start a song in Stage Tour

How to use it?

Add Text in OBS and set it to "Read from file" then point to the "currentsong.txt"
Boom you have the current song as a text on your screen.

Use it as an Automatic Scene Switcher. Download [Advanced Scene Switcher](https://github.com/WarmUpTill/SceneSwitcher) and follow these steps:
1. Start the Game.
2. In Advanced Scene Switcher you have to create two Macro. One for Menu (no song) and one for Ingame (Song Loaded)
3. At Menu Macro you need to add an If condition with the type: File and point to the currentsong.txt and Enable regular expressions with Allow partial match.
4. Then Type this for the IF macro: (^$)
5. Add another condition which have to be an AND with the Type: Process. Point to the StageTour.exe and check "and is focused"
6. Add new action
7. Switch Scene with Switch Program to Scene with name Main <Your Scene Name>
8. Duplicate this Macro and Rename it.
9. Edit the If condition to: ^(?!\s*$).+
10. Done.
   
For More help, Follow this video: https://www.youtube.com/watch?v=xYpbDfqO8gg

When a Song starts you will see it in the currentsong.txt and it should automaticly switch scenes. 
