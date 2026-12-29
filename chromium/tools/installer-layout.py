"""Rebuild the checked-in Finder template with ds-store 1.3.1 and mac-alias
2.2.2. Never open Finder or include a build machine's paths or volume IDs.
"""
from pathlib import Path
from ds_store import DSStore
from mac_alias import Alias, TargetInfo, VolumeInfo, ALIAS_KIND_FILE, ALIAS_FIXED_DISK
from mac_alias.utils import mac_epoch

art = Path(__file__).resolve().parents[1] / 'blanc/branding/beta/installer'
# The disk is created after staging. Use its volume-relative path, no CNIDs.
volume = VolumeInfo('Blanc Beta', mac_epoch, b'H+', ALIAS_FIXED_DISK, 0, b'\0\0',
                    posix_path='/Volumes/Blanc Beta')
target = TargetInfo(ALIAS_KIND_FILE, 'background.tiff', 0xffffffff, 0xffffffff,
                    mac_epoch, b'\0' * 4, b'TIFF', folder_name='.background',
                    carbon_path='Blanc Beta:.background:\0background.tiff',
                    posix_path='/.background/background.tiff')
alias = Alias(volume=volume, target=target)
with DSStore.open(str(art / 'finder-layout.bin'), 'w+') as store:
    root = store['.']
    root['vSrn'] = ('long', 1)
    root['icvl'] = ('type', b'icnv')
    root['bwsp'] = dict(ShowStatusBar=False, ShowToolbar=False, ShowSidebar=False,
                        ShowTabView=False, ShowPathbar=False, ContainerShowSidebar=False,
                        PreviewPaneVisibility=False, SidebarWidth=0,
                        WindowBounds='{{170, 170}, {620, 392}}')
    root['icvp'] = dict(viewOptionsVersion=1, arrangeBy='none', iconSize=108.0,
                        textSize=13.0, labelOnBottom=True, showItemInfo=False,
                        showIconPreview=False, gridSpacing=100.0, gridOffsetX=0.0,
                        gridOffsetY=0.0, scrollPositionX=0.0, scrollPositionY=0.0,
                        backgroundColorRed=1.0, backgroundColorGreen=1.0,
                        backgroundColorBlue=1.0, backgroundType=2,
                        backgroundImageAlias=alias.to_bytes())
    store['Blanc Beta.app']['Iloc'] = (150, 184)
    store['Applications']['Iloc'] = (470, 184)
