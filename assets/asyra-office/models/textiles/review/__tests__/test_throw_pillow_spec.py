"""Validate the actual Blender pillow artifact; never reconstruct another model."""
from collections import Counter, defaultdict
from itertools import product
import hashlib
import json
import math
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[2]
PROJECT = ROOT.parents[3]


def welded(mesh):
    points, lookup, ids = [], {}, []
    for i in range(0, len(mesh['positions']), 3):
        point = tuple(mesh['positions'][i:i+3])
        if point not in lookup:
            lookup[point] = len(points)
            points.append(point)
        ids.append(lookup[point])
    faces = [tuple(ids[i] for i in mesh['indices'][j:j+3])
             for j in range(0, len(mesh['indices']), 3)]
    return points, faces


class ThrowPillowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads((ROOT/'textiles-model-spec.json').read_text())
        cls.pillow = next(m for m in cls.data['modules'] if m['moduleId'] == 'throw-pillow')
        artifact = json.loads((PROJECT/'apps/asyra-office/src/assets/generated/lounge-upholstery.json').read_text())
        parts = artifact['assets']['throw-pillow']
        def combine(meshes):
            result={key:[] for key in ['positions','indices','normals','uvs']}
            for mesh in meshes:
                offset=len(result['positions'])//3
                result['indices'].extend(i+offset for i in mesh['indices'])
                for key in ['positions','normals','uvs']: result[key].extend(mesh[key])
            return result
        cls.meshes = {'lod0':combine([p['mesh'] for p in parts]),
                      'lod2':combine([p['distant']['mesh'] for p in parts])}
        cls.part = {'mesh':cls.meshes['lod0']}

    def test_original_reference_and_outline_landmarks(self):
        self.assertEqual(hashlib.sha256((ROOT/self.pillow['reviewDrawing']).read_bytes()).hexdigest(),
                         'c782e061aabe5b8d8ffb9b978166fae675c8e476254276de92d786c1b9df8fe9')
        curves = self.pillow['geometry']['outlineCubicSegments']
        for curve, following in zip(curves, curves[1:]+curves[:1]):
            self.assertEqual(curve[-1], following[0])
        self.assertEqual(self.pillow['overallSize'], [.32, .11, .32])
        self.assertEqual(self.pillow['productionRoute'], 'blender-background')

    def test_exported_tiers_are_closed_outward_symmetric_and_bounded(self):
        self.assertEqual(list(self.meshes), self.pillow['lod']['productionTiers'])
        for key, mesh in self.meshes.items():
            tier = next(t for t in self.pillow['lod']['tiers'] if t['id'] == key)
            points, faces = welded(mesh)
            self.assertEqual(len(faces), tier['triangleCount'])
            self.assertLessEqual(len(faces), tier['maxTriangles'])
            edges, volume = Counter(), 0
            for a,b,c in faces:
                self.assertEqual(len({a,b,c}), 3)
                for u,v in [(a,b),(b,c),(c,a)]: edges[tuple(sorted((u,v)))] += 1
                p,q,r = points[a],points[b],points[c]
                volume += sum(p[i]*(q[(i+1)%3]*r[(i+2)%3]-q[(i+2)%3]*r[(i+1)%3]) for i in range(3))/6
            self.assertTrue(all(count == 2 for count in edges.values()))
            self.assertGreater(volume, 0)
            for axis in range(3):
                self.assertAlmostEqual(min(p[axis] for p in points), self.pillow['bounds']['min'][axis], places=6)
                self.assertAlmostEqual(max(p[axis] for p in points), self.pillow['bounds']['max'][axis], places=6)
            # Float32 export tolerance, not a silhouette tolerance.
            tolerance=1e-7
            buckets=defaultdict(list)
            for point in points:
                buckets[tuple(math.floor(v/tolerance) for v in point)].append(point)
            for x,y,z in points:
                # Material-plane intersections subdivide existing triangles;
                # they are not additional symmetric membrane sampling nodes.
                if abs(abs(y)-.00075)<1e-9: continue
                for target in [(-x,y,z),(x,-y,z),(x,y,.32-z)]:
                    key=tuple(math.floor(v/tolerance) for v in target)
                    found=any(math.dist(point,target)<=tolerance
                              for offset in product((-1,0,1),repeat=3)
                              for point in buckets.get(tuple(key[i]+offset[i] for i in range(3)),()))
                    self.assertTrue(found, f'{key}: reflected surface differs by more than float32 tolerance')
            normals=mesh['normals']
            for i in range(0,len(normals),3):
                self.assertAlmostEqual(math.sqrt(sum(v*v for v in normals[i:i+3])),1,places=5)

    def test_resized_ground_contact_and_seam_landmarks(self):
        points,_ = welded(self.part['mesh'])
        seam=[p for p in points if abs(p[1]) < 1e-9]
        self.assertGreater(len(seam), 20)
        for point in [(0,0,.311),(0,0,.009),(.151,0,.16),(-.151,0,.16)]:
            self.assertLess(min(math.dist(p,point) for p in seam),1e-6)
        for size in [(.64,.055,.48),(.16,.22,.16)]:
            scale=[a/b for a,b in zip(size,self.pillow['overallSize'])]
            for axis in range(3):
                values=[p[axis]*scale[axis] for p in points]
                self.assertAlmostEqual(max(values)-min(values),size[axis],places=6)
            self.assertAlmostEqual(min(p[2]*scale[2] for p in points),0,places=6)

    def test_current_document_links_and_production_route(self):
        doc=(ROOT/'THROW-PILLOW-SPEC.md').read_text()
        for target in re.findall(r'\[[^]]+\]\(([^)]+)\)',doc):
            self.assertTrue((ROOT/target.split('#')[0]).exists(),target)
        self.assertIn('9 mm',doc)
        self.assertIn('pressure-membrane',doc)
        self.assertIn('Background Blender',self.pillow['constructionReview']['method'])
        self.assertFalse(self.pillow['constructionReview']['modelVerified'])


class MaterialPartitionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import ast
        script=PROJECT/'apps/asyra-office/scripts/build-lounge-upholstery.py'
        tree=ast.parse(script.read_text())
        function=next(node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name=='pillow_regions')
        scope={'math':math}
        exec(compile(ast.Module(body=[function],type_ignores=[]),str(script),'exec'),scope)
        cls.partition=staticmethod(scope['pillow_regions'])

    def mesh(self, points):
        return {'positions':[v for p in points for v in p], 'indices':[0,1,2],
                'normals':[0,0,1]*3,'uvs':[0,0,1,0,0,1]}

    def area(self, mesh):
        total=0
        for i in range(0,len(mesh['indices']),3):
            a,b,c=[mesh['positions'][j*3:j*3+3] for j in mesh['indices'][i:i+3]]
            u=[b[k]-a[k] for k in range(3)]; v=[c[k]-a[k] for k in range(3)]
            cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
            area=math.sqrt(sum(n*n for n in cross))/2
            self.assertGreater(area,1e-14)
            total+=area
        return total

    def test_material_subdivision_preserves_surface_area_and_plane(self):
        source=self.mesh([[-.1,-.02,.12],[.1,.02,.12],[.12,-.02,.12]])
        result=self.partition(source)
        self.assertAlmostEqual(sum(self.area(m) for m in result.values()), self.area(source),places=10)
        for region,m in result.items():
            for i in range(0,len(m['positions']),3):
                self.assertAlmostEqual(m['positions'][i+2],.12,places=9)
                y=abs(m['positions'][i+1])
                if region=='seam': self.assertLessEqual(y,.00075)
                else: self.assertGreaterEqual(y,.00075)

    def test_equality_belongs_only_to_seam_without_duplicate_surface(self):
        source=self.mesh([[0,.00075,0],[.1,.00075,0],[0,.00075,.1]])
        result=self.partition(source)
        self.assertEqual(result['body']['indices'],[])
        self.assertAlmostEqual(self.area(result['seam']),self.area(source),places=12)


if __name__ == '__main__': unittest.main(verbosity=2)
