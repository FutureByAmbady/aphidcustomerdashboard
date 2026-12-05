import unittest
from datetime import datetime, timezone
from backend.app.wind_timeline import combined_wind_page

class WindFallbackTests(unittest.TestCase):
    def row(self, hour, id=None, **extra):
        id = hour if id is None else id
        return dict(id=id, device_id="A", recorded_at=f"2026-11-01T{hour:02d}:00:00+05:30", wind_direction="N", wind_angle=0, **extra)
    def page(self, primary, operation, **kw):
        def load(table, offset, limit, *args):
            rows = primary if table == "wind_data" else operation
            if isinstance(rows, Exception): raise rows
            return rows[offset:offset+limit]
        return combined_wind_page(load, kw.get("device", ""), kw.get("start"), kw.get("end"), kw.get("offset",0), kw.get("limit",50), "*")
    def test_prefers_operation_logs_for_matching_measurements(self):
        p=self.page([self.row(12),self.row(10)], [self.row(h) for h in [13,12,11,10,9]])
        self.assertEqual([(r["recorded_at"][11:13],r["source"]) for r in p["rows"]],[("13","wind_operation_logs"),("12","wind_operation_logs"),("11","wind_operation_logs"),("10","wind_operation_logs"),("09","wind_operation_logs")])
    def test_preserves_distinct_primary_timestamps_and_deduplicates_matching_pairs(self):
        row=self.row(10); later={**row,"id":2,"recorded_at":"2026-11-01T10:30:00+05:30"}
        p=self.page([later,{**row,"id":99},row,row],[self.row(10),self.row(9),self.row(9)])
        self.assertEqual(len(p["rows"]),3)
        self.assertEqual([(r["id"],r["source"]) for r in p["rows"]],[(2,"wind_data"),(10,"wind_operation_logs"),(9,"wind_operation_logs")])
    def test_keeps_same_time_events_with_different_telemetry_and_matches_device(self):
        timestamp="2026-11-30T04:06:00+05:30"
        measurement={"id":1,"device_id":"A","recorded_at":timestamp,"wind_direction":"NE","wind_angle":45,"battery_percent":80,"battery_voltage":12.4}
        matching_op={**measurement,"id":2,"wind_direction":"ne","wind_angle":"45","battery_percent":"80","battery_voltage":"12.4","status":"SUCCESS"}
        separate={**measurement,"id":3,"wind_angle":46}
        other_device={**measurement,"id":4,"device_id":"B"}
        rows=self.page([measurement,separate,other_device],[matching_op])["rows"]
        self.assertEqual(len(rows),3)
        self.assertEqual(sorted((r["id"],r["source"]) for r in rows),[(2,"wind_operation_logs"),(3,"wind_data"),(4,"wind_data")])
    def test_empty_and_operation_only(self):
        self.assertEqual(self.page([],[])["rows"],[])
        self.assertEqual(self.page([],[self.row(9)])["rows"][0]["source"],"wind_operation_logs")
    def test_invalid_primary_and_failure_operation(self):
        bad={**self.row(10),"wind_angle":None,"wind_direction":"-"}
        operation={**bad,"status":"SENSOR_NO_DATA"}
        p=self.page([None,bad],[operation])
        self.assertEqual(p["rows"][0]["record_kind"],"operation")
        self.assertIsNone(p["rows"][0]["wind_angle"])
    def test_filters_devices_and_paging(self):
        rows=[self.row(h,id=h) for h in [13,12,11,10,9]]
        p=self.page(rows,[],start=datetime.fromisoformat("2026-11-01T10:00:00+05:30"),end=datetime.fromisoformat("2026-11-01T13:00:00+05:30"),offset=1,limit=1)
        self.assertEqual(p["rows"][0]["id"],11); self.assertTrue(p["has_more"])
        self.assertEqual(self.page(rows,[],device="B")["rows"],[])
    def test_query_failures(self):
        p=self.page(RuntimeError("secret"),[self.row(9)])
        self.assertTrue(p["partial"]); self.assertTrue(p["rows"][0]["priority_unverified"])
        self.assertNotIn("secret",p["warning"])
        p=self.page([self.row(10)],RuntimeError("secret"))
        self.assertEqual(p["rows"][0]["source"],"wind_data"); self.assertTrue(p["partial"])
        self.assertTrue(self.page(RuntimeError(),RuntimeError())["partial"])
    def test_primary_beyond_first_database_page(self):
        rows=[{**self.row(10,id=i),"recorded_at":f"2026-11-01T10:{i//60:02d}:{i%60:02d}+05:30"} for i in range(120)] + [self.row(9)]
        rows.sort(key=lambda row:(row["recorded_at"],row["id"]),reverse=True)
        p=self.page(rows,[self.row(10),self.row(9)],offset=100,limit=2)
        self.assertTrue(all(r["source"]=="wind_data" for r in p["rows"]))
