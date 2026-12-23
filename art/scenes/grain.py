"""Makes the three repeating surface textures in public/3d. See bake.py."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake import grain, reset
reset()
grain()
